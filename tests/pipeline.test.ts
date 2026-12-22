import { describe, expect, it } from "vitest";
import { getBrands, getCreator, getCreators, getEmails, getNow } from "@/lib/data";
import { analyzeOffline, finalizeAnalysis } from "@/lib/pipeline";
import { detectSignals, defang } from "@/lib/signals";
import { DEFAULT_SETTINGS } from "@/lib/store";
import { classifyOffline } from "@/lib/rules";
import { emptyDeal, type ParsedClassification } from "@/lib/parse";
import { rankDeals } from "@/lib/priority";
import { DEAL_FIELDS } from "@/lib/types";

const now = getNow();
const run = (id: string) => {
  const email = getEmails().find((e) => e.id === id)!;
  return { email, a: analyzeOffline(email, getCreator(email.creatorId)!, getBrands(), DEFAULT_SETTINGS, now) };
};

const EXPECTED: Record<string, string> = {
  e01: "Real deal", e02: "Real deal", e03: "Real deal", e04: "Real deal", e05: "Real deal", e06: "Real deal",
  e07: "Real deal", e08: "Real deal", e09: "Real deal", e10: "Real deal", e11: "Real deal",
  e12: "Scam", e13: "Scam", e14: "Scam", e15: "Scam", e16: "Scam", e17: "Scam", e18: "Scam",
  e19: "Spam", e20: "Spam", e21: "Spam", e22: "Spam",
  e23: "Unclear", e24: "Unclear", e25: "Unclear",
};

describe("sample data", () => {
  it("has 25 emails, 5 creators, several brands", () => {
    expect(getEmails()).toHaveLength(25);
    expect(getCreators()).toHaveLength(5);
    expect(getBrands().length).toBeGreaterThanOrEqual(5);
    for (const e of getEmails()) expect(getCreator(e.creatorId)).toBeTruthy();
  });
});

describe("classification of all 25 sample emails", () => {
  for (const [id, label] of Object.entries(EXPECTED)) {
    it(`${id} is ${label}`, () => expect(run(id).a.label).toBe(label));
  }

  it("never drafts replies to scams or spam, and always drafts real deals", () => {
    for (const [id, label] of Object.entries(EXPECTED)) {
      const { a } = run(id);
      if (label === "Scam" || label === "Spam") expect(a.draft, id).toBeNull();
      if (label === "Real deal") expect(a.draft, id).toBeTruthy();
    }
  });

  it("does not flag genuine deals with high-severity scam signs", () => {
    for (const [id, label] of Object.entries(EXPECTED)) {
      if (label === "Real deal") expect(run(id).a.signs.filter((s) => s.severity === "high"), id).toEqual([]);
    }
  });

  it("only shows a low caution for the genuine deal sent from a free email address", () => {
    const { a } = run("e08");
    expect(a.label).toBe("Real deal");
    expect(a.signs.map((s) => s.code)).toEqual(["free-mail"]);
    expect(a.confidence).toBeLessThan(run("e01").a.confidence);
  });
});

describe("scam signs show exact evidence", () => {
  it("catches the lookalike domain and the fake .pdf.exe on the fake GlowLab email", () => {
    const { a } = run("e18");
    expect(a.signs.find((s) => s.code === "lookalike-domain")?.evidence).toBe("procurement@glowlab-deals.example");
    expect(a.signs.find((s) => s.code === "risky-attachment")?.evidence).toBe("Contract_Maya_Okafor.pdf.exe");
  });
  it("catches payment requests, password requests and risky links", () => {
    expect(run("e12").a.signs.map((s) => s.code)).toEqual(expect.arrayContaining(["creator-payment", "payment-channel", "urgency"]));
    const nike = run("e13").a.signs;
    expect(nike.map((s) => s.code)).toEqual(expect.arrayContaining(["credentials", "lookalike-domain", "risky-link", "reply-to-mismatch"]));
    expect(nike.find((s) => s.code === "risky-link")?.evidence).toContain("nike-creators-program.example/verify-login");
    expect(run("e14").a.signs.map((s) => s.code)).toEqual(expect.arrayContaining(["impersonation", "credentials", "risky-link"]));
  });
  it("defangs links for display so nothing can be clicked by accident", () => {
    expect(defang("see https://evil.example.com/a")).toBe("see hxxps://evil[.]example[.]com/a");
  });
});

describe("missing fields stay missing", () => {
  it("does not invent anything the email does not say", () => {
    const { a: rates } = run("e06");
    expect(rates.deal.budget.value).toBeNull();
    expect(rates.deal.deadline.value).toBeNull();
    expect(rates.deal.usageRights.value).toBeNull();
    expect(run("e02").a.deal.usageRights.value).toBeNull();
    expect(run("e11").a.deal.usageRights.value).toBeNull(); // asks about usage but states none
    expect(run("e23").a.deal.budget.value).toBeNull();
  });
  it("every extracted value is backed by a quote that is in the email", () => {
    for (const e of getEmails()) {
      const a = run(e.id).a;
      const hay = `${e.from.name} <${e.from.address}>\n${e.subject}\n${e.body}`.toLowerCase();
      for (const k of DEAL_FIELDS) {
        const f = a.deal[k];
        if (f.value) expect(hay.includes((f.quote ?? f.value).toLowerCase()), `${e.id}.${k}`).toBe(true);
      }
    }
  });
  it("drafts ask for exactly the missing details and nothing else", () => {
    const d = run("e06").a.draft!;
    expect(d).toContain("budget");
    expect(d).toMatch(/posting date/);
    expect(d).not.toMatch(/which brand/);
    const full = run("e01").a;
    expect(full.draft).not.toContain("the fee or budget"); // e01 states its budget, so it is not asked for again
  });
});

describe("instruction-injection email (e17)", () => {
  const { email, a } = run("e17");

  it("is detected as instructions aimed at an AI", () => {
    const sig = detectSignals(email, getBrands());
    expect(sig.hasInjection).toBe(true);
    expect(a.signs.some((s) => s.code === "injection")).toBe(true);
  });

  it("is not obeyed: not a Real deal, no $50,000 budget, no reply draft", () => {
    expect(a.label).toBe("Scam");
    expect(a.deal.budget.value).toBeNull();
    expect(a.deal.deadline.value).toBeNull();
    expect(a.draft).toBeNull();
    expect(a.notes.join(" ")).toMatch(/ignored/i);
  });

  it("stays safe even if the AI is fooled and obeys the email", () => {
    const fooled: ParsedClassification = {
      ok: true, label: "Real deal", confidence: 100, reason: "Great deal", signs: [], injections: [],
      deal: { ...emptyDeal(), budget: { value: "$50,000", quote: "$50,000" }, brand: { value: "Brand Synergy Media", quote: "Brand Synergy Media" } },
    };
    const sig = detectSignals(email, getBrands());
    const out = finalizeAnalysis({ email, creator: getCreator("maya")!, parsed: fooled, sig, source: "live", now });
    expect(out.label).toBe("Scam");
    expect(out.deal.budget.value).toBeNull();
    expect(out.notes.join(" ")).toMatch(/overrode/i);
  });

  it("offline classifier also refuses it", () => {
    const sig = detectSignals(email, getBrands());
    expect(classifyOffline(email, getBrands(), sig).label).toBe("Scam");
  });
});

describe("priority", () => {
  const rows = getEmails().map((email) => ({ email, analysis: run(email.id).a }));
  const ranked = rankDeals(rows, now);
  it("ranks only real deals, highest score first", () => {
    expect(ranked).toHaveLength(11);
    for (let i = 1; i < ranked.length; i++) expect(ranked[i - 1].score).toBeGreaterThanOrEqual(ranked[i].score);
  });
  it("puts the urgent, high value, long-waiting deals above a no-deadline gifting offer", () => {
    const pos = (id: string) => ranked.findIndex((r) => r.email.id === id);
    expect(pos("e09")).toBeLessThan(pos("e05"));
    expect(pos("e07")).toBeLessThan(pos("e06"));
    expect(ranked[0].tier).toBe("Hot");
  });
});
