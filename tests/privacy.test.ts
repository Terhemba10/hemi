import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { decrypt, encrypt } from "@/lib/crypto";
import { makeRedactor } from "@/lib/pii";
import { withPrivacyFilter } from "@/lib/ai";
import { getBrands, getCreator, getEmails, getNow } from "@/lib/data";
import { analyzeLive } from "@/lib/pipeline";
import { resetCooldowns, setFetchForTests } from "@/lib/providers";
import { DEFAULT_SETTINGS } from "@/lib/settings-default";
import type { Email } from "@/lib/types";

describe("encryption at rest", () => {
  it("round-trips, uses a fresh nonce each time, and rejects tampering", () => {
    const a = encrypt("hello"), b = encrypt("hello");
    expect(a).not.toBe(b);
    expect(a).not.toContain("hello");
    expect(decrypt(a)).toBe("hello");
    expect(() => decrypt(a.slice(0, -4) + "AAAA")).toThrow();
  });
  it("needs a 32-byte key; production refuses to run without one", () => {
    const saved = { ...process.env };
    process.env.ENCRYPTION_KEY = Buffer.alloc(16).toString("base64");
    expect(() => encrypt("x")).toThrow(/32 bytes/);
    process.env.ENCRYPTION_KEY = "";
    (process.env as Record<string, string>).NODE_ENV = "production";
    expect(() => encrypt("x")).toThrow(/ENCRYPTION_KEY/);
    process.env = saved;
  });
  it("a different key can not read the data", () => {
    const saved = { ...process.env };
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("base64");
    const blob = encrypt("secret");
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 2).toString("base64");
    expect(() => decrypt(blob)).toThrow();
    process.env = saved;
  });
});

describe("personal data filter", () => {
  it("replaces email names, phone numbers and long digit strings, keeps the domain, and restores them", () => {
    const r = makeRedactor();
    const text = "Write to jane.doe@brandco.example or call +1 (415) 555-0134. IBAN 12345678901234. Budget $12,500, due 2026-12-18, 3 reels.";
    const out = r.redact(text);
    expect(out).not.toContain("jane.doe");
    expect(out).not.toContain("555-0134");
    expect(out).not.toContain("12345678901234");
    expect(out).toContain("@brandco.example");
    expect(out).toContain("$12,500");
    expect(out).toContain("2026-12-18");
    expect(r.restore(out)).toBe(text);
  });
  it("uses the same placeholder for the same value and restores inside JSON safely", () => {
    const r = makeRedactor();
    const a = r.redact("a@x.example and a@x.example");
    expect(a).toBe("[EMAIL_1]@x.example and [EMAIL_1]@x.example");
    const j = r.restoreJson('{"reason":"mail [EMAIL_1]@x.example"}');
    expect(JSON.parse(j).reason).toBe("mail a@x.example");
  });
  it("leaves ordinary numbers, prices and dates alone", () => {
    const r = makeRedactor();
    const t = "2 reels for $2,000 by 12/28/2026, or 15 January 2027. Call it 24 hours.";
    expect(r.redact(t)).toBe(t);
    expect(r.count()).toBe(0);
  });
});

describe("what really goes to Gemini in free mode", () => {
  const saved = { ...process.env };
  const geminiOk = (t: string) => new Response(JSON.stringify({ status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: t }] }] }), { status: 200 });
  beforeEach(() => {
    resetCooldowns();
    for (const k of ["GROQ_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
    Object.assign(process.env, { GEMINI_API_KEY: "AIzaFAKE-gemini-key-0123456789", AI_RETRY_BASE_MS: "0", GEMINI_MIN_INTERVAL_MS: "0" });
  });
  afterEach(() => { setFetchForTests(null); process.env = { ...saved }; });

  const email: Email = { ...getEmails()[1], id: "p-pii", pasted: true, from: { name: "Jane", address: "jane.doe@brandco.example" }, body: "Hi! Budget $2,000 for 2 reels. Reach me at +1 415 555 0134 or jane.doe@brandco.example." };
  const run = (on: boolean) => withPrivacyFilter(on, () => analyzeLive(email, getCreator(getEmails()[1].creatorId)!, getBrands(), DEFAULT_SETTINGS, getNow()));

  function capture() {
    const sent: string[] = [];
    setFetchForTests(async (_u, init) => {
      sent.push(String(init?.body));
      return geminiOk(sent.length === 1 ? JSON.stringify({ label: "Real deal", confidence: 90, reason: "Contact [EMAIL_1]@brandco.example offers $2,000.", scam_signs: [], deal: { budget: { value: "$2,000", quote: "$2,000" } } }) : "Hi Jane, thanks!");
    });
    return sent;
  }

  it("free mode: personal details never leave, and are restored in the result", async () => {
    const sent = capture();
    const a = await run(true);
    expect(sent.length).toBeGreaterThan(0);
    for (const body of sent) {
      expect(body).not.toContain("jane.doe");
      expect(body).not.toContain("555 0134");
    }
    expect(sent[0]).toContain("[EMAIL_1]@brandco.example");
    expect(a.reason).toContain("jane.doe@brandco.example"); // placeholder put back
  });
  it("paid mode: text is sent as is", async () => {
    const sent = capture();
    await run(false);
    expect(sent[0]).toContain("jane.doe@brandco.example");
  });
  it("429 from Google is retried, then shown as a friendly failure (offline result), never as a raw error", async () => {
    let calls = 0;
    setFetchForTests(async () => { calls++; return new Response(JSON.stringify({ error: { message: "RESOURCE_EXHAUSTED quota" } }), { status: 429, headers: { "retry-after": "0" } }); });
    const a = await run(true);
    expect(calls).toBeGreaterThan(1); // retried with backoff
    expect(a.source).not.toBe("live"); // falls back to offline checks
    expect(a.unjudged).toBe(true);
  });
});
