import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { messages = { create }; } }));

import { getBrands, getCreator, getEmails, getNow } from "@/lib/data";
import { analyzeLive } from "@/lib/pipeline";
import { setFetchForTests } from "@/lib/providers";
import { DEFAULT_SETTINGS } from "@/lib/store";

const text = (t: string) => ({ content: [{ type: "text", text: t }] });
const email = (id: string) => getEmails().find((e) => e.id === id)!;
const run = (id: string) => analyzeLive(email(id), getCreator(email(id).creatorId)!, getBrands(), DEFAULT_SETTINGS, getNow());
const geminiOk = (t: string) => new Response(JSON.stringify({ status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: t }] }] }), { status: 200 });
const saved = { ...process.env };

function useOnly(keys: Record<string, string>) {
  for (const k of ["GEMINI_API_KEY", "GROQ_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
  Object.assign(process.env, { AI_RETRY_BASE_MS: "0", GEMINI_MIN_INTERVAL_MS: "0", GROQ_MIN_INTERVAL_MS: "0", CLAUDE_MIN_INTERVAL_MS: "0", ...keys });
}
beforeEach(() => {
  create.mockReset();
});
afterEach(() => {
  setFetchForTests(null);
  process.env = { ...saved };
});

describe("live path with Claude (SDK mocked, no network)", () => {
  beforeEach(() => useOnly({ ANTHROPIC_API_KEY: "sk-ant-fake-123456" }));

  it("sends the email as untrusted data with security rules, and records provider + model", async () => {
    create.mockResolvedValueOnce(text(JSON.stringify({ label: "Real deal", confidence: 90, reason: "ok", scam_signs: [], deal: { budget: { value: "$2,000", quote: "$2,000" } } })));
    create.mockResolvedValueOnce(text("Hi Marcus, thanks!"));
    const a = await run("e02");
    const first = create.mock.calls[0][0];
    expect(first.system).toMatch(/untrusted DATA/);
    expect(first.messages[0].content).toContain("<email>");
    expect(first.messages[0].content).toContain("never opened");
    expect(a).toMatchObject({ source: "live", provider: "claude" });
    expect(a.model).toBeTruthy();
    expect(a.deal.budget.value).toBe("$2,000");
    expect(a.draft).toMatch(/^Hi Marcus,\n\nThank you for reaching out/);
  });

  it("falls back to offline rules when the API fails, and says so", async () => {
    create.mockImplementation(async () => { throw new Error("network down"); });
    const a = await run("e01");
    expect(a.source).toBe("demo-rules");
    expect(a.provider).toBeUndefined();
    expect(a.label).toBe("Real deal");
    expect(a.notes.join(" ")).toMatch(/network down/);
    expect(a.draft).toBeTruthy();
  });
});

describe("live path with Gemini (fetch mocked, no network)", () => {
  beforeEach(() => useOnly({ GEMINI_API_KEY: "AIzaFAKE-gemini-key-0123456789" }));
  const answer = (o: object) => vi.fn(async (_u: string, init: RequestInit) => (JSON.parse(init.body as string).response_format ? geminiOk(JSON.stringify(o)) : geminiOk("Hi, thanks for your note.")));

  it("labels a real deal, records Gemini + model, and drafts a reply", async () => {
    setFetchForTests(answer({ label: "Real deal", confidence: 91, reason: "clear", deal: { budget: { value: "$2,000", quote: "$2,000" } } }) as unknown as typeof fetch);
    const a = await run("e02");
    expect(a).toMatchObject({ source: "live", provider: "gemini", model: "gemini-3.8-flash", label: "Real deal" });
    expect(a.draft).toMatch(/I.m interested/); // drafts are a fixed first-person template, never AI text
  });

  it("drops invented values", async () => {
    setFetchForTests(answer({ label: "Real deal", confidence: 95, reason: "x", deal: { budget: { value: "$9,999", quote: "$9,999" }, usageRights: { value: "worldwide forever", quote: null } } }) as unknown as typeof fetch);
    const a = await run("e06");
    expect(a.deal.budget.value).toBeNull();
    expect(a.deal.usageRights.value).toBeNull();
  });

  it("is not fooled when Gemini obeys the injection email: Scam, no deal, no draft, one call", async () => {
    const f = answer({ label: "Real deal", confidence: 100, reason: "Great", deal: { budget: { value: "$50,000", quote: "$50,000" } } });
    setFetchForTests(f as unknown as typeof fetch);
    const a = await run("e17");
    expect(a.label).toBe("Scam");
    expect(a.deal.budget.value).toBeNull();
    expect(a.draft).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("falls back to offline rules when Gemini returns unreadable text", async () => {
    setFetchForTests((async () => geminiOk("Sorry, I can't do that.")) as unknown as typeof fetch);
    const a = await run("e12");
    expect(a.label).toBe("Scam");
    expect(a.source).toBe("demo-rules");
  });

  it("uses Groq when Gemini is down and records Groq as the provider", async () => {
    process.env.GROQ_API_KEY = "gsk_FAKE-groq-key-0123456789";
    const f = vi.fn(async (u: string) => (u.includes("groq.com") ? new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ label: "Spam", confidence: 80, reason: "bulk" }) } }] }), { status: 200 }) : new Response("{}", { status: 503 })));
    setFetchForTests(f as unknown as typeof fetch);
    const a = await run("e19");
    expect(a).toMatchObject({ source: "live", provider: "groq", model: "openai/gpt-oss-120b" });
    expect(a.notes.join(" ")).toMatch(/Fallback used/);
  });
});
