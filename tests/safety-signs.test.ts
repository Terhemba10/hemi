import { describe, expect, it } from "vitest";
import { getBrands, getCreator, getEmails } from "@/lib/data";
import { AI_UNAVAILABLE_TEXT, DEMO_UNJUDGED_REASON, analyzeUnjudged } from "@/lib/pipeline";
import { detectSignals, wordClip } from "@/lib/signals";
import type { Email } from "@/lib/types";

const brands = getBrands();
const ME = { ...getCreator("maya")!, id: "me", name: "Terhemba Alumo" };

/** The "URGENT sponsorship payment" email: company-style .xyz sender, Gmail Reply-To, asks the creator to pay first. */
const URGENT: Email = {
  id: "p-urgent",
  creatorId: "me",
  pasted: true,
  from: { name: "Brand Partnerships", address: "sponsorships@brandboost-media.xyz" },
  replyTo: "sample-sender-11@gmail.com",
  subject: "URGENT sponsorship payment",
  receivedAt: new Date().toISOString(),
  attachments: [],
  body: `Congratulations, you have been selected for a $5,000 sponsorship. To release the funds you must pay a refundable account verification and payment processing fee of $150 within 24 hours, otherwise your slot will be given to another creator.`,
};

const codes = (e: Email) => detectSignals(e, brands).signs.map((s) => s.code);

describe("1. evidence is cut on a word boundary", () => {
  it("wordClip never leaves half a word and adds an ellipsis", () => {
    const t = "you must pay a refundable account verification and payment processing fee of $150 within 24 hours";
    for (let n = 20; n < t.length; n++) {
      const c = wordClip(t, n);
      expect(c.length, `n=${n}`).toBeLessThanOrEqual(n);
      expect(c.endsWith("…")).toBe(true);
      const body = c.slice(0, -1);
      expect(t.startsWith(body), `n=${n}: ${c}`).toBe(true);
      expect(t[body.length] === " " || body.length === t.length, `n=${n} cut mid-word: ${c}`).toBe(true);
    }
    expect(wordClip("short", 50)).toBe("short");
  });
  it("the 'Asks you to send money first' evidence on the URGENT email ends on a whole word", () => {
    const s = detectSignals(URGENT, brands).signs.find((x) => x.code === "creator-payment")!;
    expect(s.title).toBe("Asks you to send money first");
    expect(s.evidence).not.toMatch(/processin…$/);
    const last = s.evidence.replace(/…$/, "").split(" ").pop()!;
    expect(URGENT.body).toMatch(new RegExp(`\\b${last.replace(/[$.]/g, "\\$&")}`));
    // and the scam reason sentence is clipped the same way
    const a = analyzeUnjudged(URGENT, ME, brands, new Date());
    const quoted = [...a.reason.matchAll(/“([^”]*)”/g)].map((m) => m[1]);
    expect(quoted.length).toBeGreaterThan(0);
    for (const q of quoted) {
      const body = q.replace(/…$/, "");
      const at = URGENT.body.indexOf(body);
      expect(at, q).toBeGreaterThanOrEqual(0);
      if (q.endsWith("…")) expect(URGENT.body[at + body.length], `cut mid-word: ${q}`).toBe(" ");
    }
  });
});

describe("2. plain wording when the AI did not run", () => {
  it("visitor text is exactly the requested sentence; the .env.local wording is kept for the demo build only", () => {
    expect(AI_UNAVAILABLE_TEXT).toBe("Hemi's free AI is busy or used up today, so only the automatic safety checks ran. Full analysis works when the allowance resets.");
    expect(DEMO_UNJUDGED_REASON).toMatch(/Add an AI key/);
    expect(AI_UNAVAILABLE_TEXT).not.toMatch(/\.env\.local|Demo mode|AI key/);
  });
  it("with an AI key on the server the stored reason is the visitor text, without one it is the demo text", () => {
    const calm = getEmails().find((e) => e.id === "e02")!;
    const saved = { ...process.env };
    try {
      process.env.GEMINI_API_KEY = "AIzaFAKE-test-key-0123456789";
      const a = analyzeUnjudged({ ...calm, pasted: true }, ME, brands, new Date());
      expect(a.reason).toBe(AI_UNAVAILABLE_TEXT);
      for (const k of ["GEMINI_API_KEY", "GROQ_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
      const b = analyzeUnjudged({ ...calm, pasted: true }, ME, brands, new Date());
      expect(b.reason).toBe(DEMO_UNJUDGED_REASON);
    } finally {
      process.env = saved;
    }
  });
});

describe("3. new signs on the URGENT sponsorship payment email", () => {
  const signs = detectSignals(URGENT, brands).signs;
  it("flags the free-mail Reply-To on a company-style sender, at medium severity, worded as a sign", () => {
    const s = signs.find((x) => x.code === "reply-to-mismatch")!;
    expect(s.severity).toBe("medium");
    expect(s.title).toMatch(/^Sign: .*free-mail address \(gmail\.com\).*company-style/);
    expect(s.evidence).toContain("sample-sender-11@gmail.com");
    expect(s.title).not.toMatch(/proof|proves|definitely/i);
  });
  it("flags the .xyz sender domain, at medium severity, worded as a sign", () => {
    const s = signs.find((x) => x.code === "risky-sender-tld")!;
    expect(s.severity).toBe("medium");
    expect(s.title).toMatch(/^Sign: .*\.xyz/);
    expect(s.evidence).toBe("sponsorships@brandboost-media.xyz");
  });
  it("is a Scam overall (money first is a clear scam sign) and keeps the new signs in the list", () => {
    const a = analyzeUnjudged(URGENT, ME, brands, new Date());
    expect(a.label).toBe("Scam");
    expect(a.signs.map((s) => s.code)).toEqual(expect.arrayContaining(["creator-payment", "reply-to-mismatch", "risky-sender-tld"]));
  });
  it("other abused endings are flagged and ordinary ones are not", () => {
    for (const tld of ["top", "click", "icu", "buzz"]) expect(codes({ ...URGENT, from: { name: "X", address: `a@brand.${tld}` }, replyTo: null })).toContain("risky-sender-tld");
    for (const tld of ["com", "co", "io", "app", "agency", "de", "uk"]) expect(codes({ ...URGENT, from: { name: "X", address: `a@brand.${tld}` }, replyTo: null })).not.toContain("risky-sender-tld");
  });
  it("a different non-free Reply-To is also a medium sign, but the same company or a mailing service is not", () => {
    const base = { ...URGENT, from: { name: "X", address: "a@acme.example" } };
    expect(detectSignals({ ...base, replyTo: "b@other-company.example" }, brands).signs.find((s) => s.code === "reply-to-mismatch")?.title).toMatch(/^Sign: replies would go to a different address/);
    expect(codes({ ...base, replyTo: "deals@acme.example" })).not.toContain("reply-to-mismatch");
    expect(codes({ ...base, replyTo: "deals@mail.acme.example" })).not.toContain("reply-to-mismatch"); // same company, subdomain
    expect(codes({ ...base, from: { name: "X", address: "hello@mail4821.mcsv.net" }, replyTo: "partnerships@acme.example" })).not.toContain("reply-to-mismatch");
    // a free-mail sender replying to its own free-mail address is not a "company vs free mail" case
    expect(codes({ ...base, from: { name: "X", address: "sample-sender-12@gmail.com" }, replyTo: "sample-sender-12@gmail.com" })).not.toContain("reply-to-mismatch");
  });
});

describe("4. real brand deals from normal company domains are not flagged by the new signals", () => {
  const real = getEmails().filter((e) => ["e01", "e02", "e03", "e04", "e06", "e07", "e09", "e10", "e11"].includes(e.id));
  for (const e of real) {
    it(`${e.id} (${e.from.address}) gets neither new sign`, () => {
      expect(codes(e)).not.toContain("risky-sender-tld");
      expect(codes(e)).not.toContain("reply-to-mismatch");
    });
  }
  it("the Glow Skincare style email from a company domain with no Reply-To is clean", () => {
    const e: Email = { ...URGENT, from: { name: "Maya Collins", address: "maya@glowskincare.example" }, replyTo: null, subject: "Collab", body: "We would like one reel, $500 flat fee, posted by January 15, organic only." };
    expect(codes(e)).toEqual([]);
  });
  it("a real brand whose Reply-To is its own partnerships mailbox is not flagged", () => {
    const e: Email = { ...URGENT, from: { name: "Maya", address: "maya@glowskincare.example" }, replyTo: "partnerships@glowskincare.example", subject: "Collab", body: "One reel, $500." };
    expect(codes(e)).toEqual([]);
  });
});
