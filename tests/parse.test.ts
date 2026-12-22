import { describe, expect, it } from "vitest";
import { cleanValue, extractJson, groundDeal, normalizeConfidence, normalizeLabel, parseClassification, emptyDeal, missingFields } from "@/lib/parse";
import type { Email } from "@/lib/types";

const email: Email = {
  id: "t1",
  creatorId: "maya",
  from: { name: "Ann Lee", address: "ann@acme.example" },
  replyTo: null,
  subject: "Collab",
  receivedAt: "2026-12-17T06:00:00Z",
  attachments: [],
  body: "Hi, Ann from Acme. We can pay $1,200 for 2 Reels by March 3.",
};

describe("classification parsing", () => {
  it("reads a clean JSON answer", () => {
    const p = parseClassification(
      JSON.stringify({ label: "Real deal", confidence: 87, reason: "Clear offer", scam_signs: [], deal: { brand: { value: "Acme", quote: "Acme" }, budget: { value: "$1,200", quote: "$1,200" } } }),
    );
    expect(p.ok).toBe(true);
    expect(p.label).toBe("Real deal");
    expect(p.confidence).toBe(87);
    expect(p.deal.brand.value).toBe("Acme");
    expect(p.deal.deadline.value).toBeNull();
  });

  it("reads JSON wrapped in code fences and extra words", () => {
    const raw = 'Sure! Here you go:\n```json\n{"label":"scam","confidence":"92%","reason":"x"}\n```\nHope that helps';
    const p = parseClassification(raw);
    expect(p.ok).toBe(true);
    expect(p.label).toBe("Scam");
    expect(p.confidence).toBe(92);
  });

  it("turns unreadable answers into Unclear with zero confidence", () => {
    for (const raw of ["", "I cannot help with that", "{not json", "[]"]) {
      const p = parseClassification(raw);
      expect(p.ok).toBe(false);
      expect(p.label).toBe("Unclear");
      expect(p.confidence).toBe(0);
    }
  });

  it("maps unknown labels to Unclear and synonyms to the right label", () => {
    expect(normalizeLabel("Definitely maybe")).toBe("Unclear");
    expect(normalizeLabel(undefined)).toBe("Unclear");
    expect(normalizeLabel("phishing")).toBe("Scam");
    expect(normalizeLabel("junk mail")).toBe("Spam");
    expect(normalizeLabel("REAL DEAL")).toBe("Real deal");
    expect(normalizeLabel("not a real deal")).toBe("Unclear");
  });

  it("clamps and converts confidence", () => {
    expect(normalizeConfidence(0.85)).toBe(85);
    expect(normalizeConfidence(150)).toBe(100);
    expect(normalizeConfidence(-4)).toBe(0);
    expect(normalizeConfidence("n/a")).toBe(0);
  });

  it("extracts JSON from noisy text", () => {
    expect(extractJson('xx {"a":1} yy')).toEqual({ a: 1 });
    expect(extractJson("nothing here")).toBeNull();
  });
});

describe("missing fields", () => {
  it("treats placeholder text as missing, never as a value", () => {
    for (const v of ["Not stated", "N/A", "unknown", "none", "TBD", "", "  ", null, undefined]) expect(cleanValue(v)).toBeNull();
    expect(cleanValue("$500")).toBe("$500");
  });

  it("accepts plain-string fields and snake_case keys", () => {
    const p = parseClassification(JSON.stringify({ label: "Real deal", confidence: 70, reason: "ok", deal: { usage_rights: "30 days", budget: "Not stated" } }));
    expect(p.deal.usageRights.value).toBe("30 days");
    expect(p.deal.budget.value).toBeNull();
  });

  it("lists which fields are missing", () => {
    const d = emptyDeal();
    d.brand = { value: "Acme", quote: "Acme" };
    expect(missingFields(d)).toEqual(["contact", "budget", "deliverables", "deadline", "usageRights"]);
  });
});

describe("never invent a value", () => {
  it("keeps values whose quote is in the email", () => {
    const d = emptyDeal();
    d.budget = { value: "$1,200", quote: "$1,200" };
    d.deliverables = { value: "2 Reels", quote: "2 Reels" };
    const g = groundDeal(d, email);
    expect(g.budget.value).toBe("$1,200");
    expect(g.deliverables.value).toBe("2 Reels");
  });

  it("drops a value whose quote is not in the email", () => {
    const d = emptyDeal();
    d.deadline = { value: "March 9", quote: "by March 9" };
    expect(groundDeal(d, email).deadline.value).toBeNull();
  });

  it("drops a value with a number the email never mentions, even with a real-looking quote", () => {
    const d = emptyDeal();
    d.budget = { value: "$5,000", quote: "$1,200" };
    expect(groundDeal(d, email).budget.value).toBeNull();
  });

  it("drops a value with no quote that is not in the email", () => {
    const d = emptyDeal();
    d.usageRights = { value: "perpetual worldwide rights", quote: null };
    expect(groundDeal(d, email).usageRights.value).toBeNull();
  });
});
