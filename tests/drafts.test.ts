import { describe, expect, it } from "vitest";
import { getBrands, getCreator, getEmails, getNow } from "@/lib/data";
import { buildDraft, cleanBrand, requestedDetails, signOff } from "@/lib/draft";
import { emptyDeal } from "@/lib/parse";
import { analyzeOffline, finalizeAnalysis } from "@/lib/pipeline";
import { detectSignals } from "@/lib/signals";
import type { Creator, Email, Settings } from "@/lib/types";

// A signed-up user: onboarding saves the name as BOTH the manager name and the signature line (this used to print the name twice).
const USER: Settings = { managerName: "Terhemba Alumo", agencyName: "", signature: "Terhemba Alumo" };
const ME: Creator = { ...getCreator("maya")!, id: "me", name: "Terhemba Alumo", handle: "", niche: "brand deals" };

const GLOW: Email = {
  id: "p-glow",
  creatorId: "me",
  pasted: true,
  from: { name: "Maya Collins", address: "maya@glowskincare-example.example" },
  replyTo: null,
  subject: "Collab: vitamin C serum reel",
  receivedAt: new Date().toISOString(),
  attachments: [],
  body: `Hi there,

I'm Maya from Glow Skincare. We love your content and would like to work with you on one Instagram reel featuring our new vitamin C serum.

Offer: $500 flat fee. We'll ship the product free.
Deliverable: 1 reel (30-45 seconds) plus 3 story frames.
Deadline: posted by January 15.
Usage: organic only, no paid ads.

If you're interested, reply with your rates and availability and I'll send the contract.

Best,
Maya Collins
Partnerships, Glow Skincare`,
};

// Four more brand-deal emails from the sample set (each is a real deal that gets a draft).
const OTHERS = ["e01", "e02", "e03", "e07"].map((id) => getEmails().find((e) => e.id === id)!);
const CASES: [string, Email][] = [["Glow Skincare", GLOW], ...OTHERS.map((e): [string, Email] => [e.subject.slice(0, 40), { ...e, creatorId: "me", pasted: true }])];

const draftFor = (email: Email, settings = USER) => {
  const a = analyzeOffline(email, ME, getBrands(), settings, email.id === "p-glow" ? new Date() : getNow());
  return { a, draft: a.draft };
};

describe("brand-deal reply drafts", () => {
  for (const [name, email] of CASES) {
    describe(name, () => {
      const { a, draft } = draftFor(email);

      it("is a brand deal with a draft", () => {
        expect(["Real deal", "Unclear"]).toContain(a.label);
        expect(draft).toBeTruthy();
      });
      it("is written in the first person, never about the creator in the third person", () => {
        const d = draft!;
        expect(d).toMatch(/\bI'm interested\b/);
        expect(d).toMatch(/\bI('ll| would|'m)\b|\bmy\b/);
        expect(d).not.toMatch(/thinking of|on behalf of|\bshe\b|\bher\b|\bhe\b|\bhis\b|\bthey would\b/i);
        expect(d).not.toContain(ME.name.split(" ")[0] + " would"); // no "Terhemba would be happy…"
        expect(d.split("\n").filter((l) => !l.startsWith("Hi ") && l !== USER.managerName).join(" ")).not.toContain(ME.name);
      });
      it("thanks the sender by first name and shows interest", () => {
        const first = (a.deal.contact.value ?? email.from.name).split(" ")[0];
        expect(draft).toMatch(new RegExp(`^Hi ${first},`));
        expect(draft).toMatch(/Thank you for reaching out/);
      });
      it("asks for the missing details: contract and payment terms, revisions, and what the email left out", () => {
        const d = draft!;
        expect(d).toMatch(/contract and payment terms/);
        expect(d).toMatch(/revision or approval rounds/);
        if (!/\b(19|20)\d{2}\b/.test(a.deal.deadline.value ?? "")) expect(d).toMatch(/full posting date, including the year/);
        if (!/\b\d+\s*[- ]?(day|week|month|year)s?\b|perpetu/i.test(a.deal.usageRights.value ?? "")) expect(d).toMatch(/usage rights last|for how long/);
      });
      it("says nothing is confirmed until agreed in writing", () => {
        expect(draft).toMatch(/Nothing is confirmed until we've agreed everything in writing/);
      });
      it("makes no commitment: no rate, no date, no availability, no acceptance, no sensitive details", () => {
        const d = draft!;
        expect(d).not.toMatch(/\$\s?\d|\d[\d,.]*\s?(usd|eur|gbp)\b/i); // no amounts at all
        expect(d).not.toMatch(/\bavailab/i);
        expect(d).not.toMatch(/\b(I (accept|agree|confirm|can do|will do)|deal!|sounds (great|good)|happy to (accept|do)|my rate|my fee)\b/i);
        expect(d).not.toMatch(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d/i);
        expect(d).not.toMatch(/\biban\b|\bswift\b|routing|account number|\bssn\b|passport|password|https?:\/\//i);
      });
      it("is signed exactly once with the user's name", () => {
        const d = draft!;
        expect(d.split("Terhemba Alumo").length - 1).toBe(1);
        expect(d.match(/^Best,$/gm)?.length).toBe(1);
        expect(d.trim().endsWith("Terhemba Alumo")).toBe(true);
      });
    });
  }

  it("the Glow Skincare draft asks for the year, the usage length, the contract and the revisions, and nothing it already knows", () => {
    const d = draftFor(GLOW).draft!;
    expect(d).toContain("Hi Maya,");
    expect(d).toContain("working with Glow Skincare");
    expect(d).toMatch(/full posting date, including the year/);
    expect(d).toMatch(/how long the usage rights last/);
    expect(d).not.toMatch(/the fee or budget/); // $500 was stated
    expect(d).not.toMatch(/exactly what content/); // deliverables were stated
    expect(d).not.toMatch(/confirmed work email address/); // sender address is present
  });
  it("asks for the sender's confirmed address when it is missing, and for a company address when it is a free-mail one", () => {
    const base = draftFor(GLOW).a.deal;
    expect(requestedDetails({ ...GLOW, from: { name: "Maya", address: "uploaded-file@hemi.invalid" } }, base)).toContain("your confirmed work email address");
    expect(requestedDetails({ ...GLOW, from: { name: "Maya", address: "sample-sender-06@gmail.com" } }, base).join(" ")).toMatch(/company's own domain/);
  });
});

describe("brand name in the sentence", () => {
  it("is cut at the end of a sentence, so a sloppy extraction can not leave stray words in the draft", () => {
    const deal = draftFor(GLOW).a.deal;
    const sloppy = { ...deal, brand: { ...deal.brand, value: "Glow Skincare. We" } };
    const d = buildDraft({ email: GLOW, creator: ME, deal: sloppy, label: "Real deal", settings: USER })!;
    expect(d).toContain("about working with Glow Skincare.");
    expect(d).not.toMatch(/Skincare\. We\b/);
    expect(cleanBrand("Dewy Drops, our new serum! Hello")).toBe("Dewy Drops, our new serum");
    expect(cleanBrand("https://x.example/y")).toBeNull();
    expect(cleanBrand("x".repeat(80))).toBeNull();
    expect(cleanBrand(null)).toBeNull();
  });
  it("a brand that can not be cleaned is asked for instead", () => {
    const deal = draftFor(GLOW).a.deal;
    const none = { ...deal, brand: { ...deal.brand, value: "x".repeat(80) } };
    expect(buildDraft({ email: GLOW, creator: ME, deal: none, label: "Real deal", settings: USER })!).toContain("which brand or company this is for");
  });
});

describe("signature", () => {
  it("is printed once even when the saved signature equals the name (what onboarding saves)", () => {
    expect(signOff({ managerName: "Sam Lee", agencyName: "", signature: "Sam Lee" })).toEqual(["Best,", "Sam Lee"]);
    expect(signOff({ managerName: "Sam Lee", agencyName: "", signature: "sam lee" })).toEqual(["Best,", "Sam Lee"]);
  });
  it("keeps a role line, without repeating the name", () => {
    expect(signOff({ managerName: "Sam Lee", agencyName: "", signature: "Sam Lee, Creator" })).toEqual(["Best,", "Sam Lee", "Creator"]);
    expect(signOff({ managerName: "Sam Lee", agencyName: "", signature: "Creator at Lee Media" })).toEqual(["Best,", "Sam Lee", "Creator at Lee Media"]);
    expect(signOff({ managerName: "Sam Lee", agencyName: "", signature: "Thanks, Sam Lee (he/him)" })).toEqual(["Best,", "Sam Lee"]);
  });
  it("the safe 'Needs checking' draft is first person and signed once too", () => {
    const e = getEmails().find((x) => x.id === "e05")!;
    const d = buildDraft({ email: e, creator: ME, deal: analyzeOffline(e, ME, getBrands(), USER, getNow()).deal, label: "Needs checking", settings: USER })!;
    expect(d).toMatch(/I'm interested/);
    expect(d).not.toMatch(/Terhemba (is|would)|\bwe'd\b|\bwe'll\b/);
    expect(d.split("Terhemba Alumo").length - 1).toBe(1);
  });
  it("scams and spam never get a draft", () => {
    for (const label of ["Scam", "Spam"] as const) expect(buildDraft({ email: GLOW, creator: ME, deal: draftFor(GLOW).a.deal, label, settings: USER })).toBeNull();
  });
});

describe("brand name is cleaned at the source", () => {
  it("cleanBrand cuts at sentence punctuation and drops dangling words", () => {
    expect(cleanBrand("Glow Skincare. We")).toBe("Glow Skincare");
    expect(cleanBrand("Glow Skincare We")).toBe("Glow Skincare");
    expect(cleanBrand("Glow Skincare. We love your content")).toBe("Glow Skincare");
    expect(cleanBrand("Kite Mobile is")).toBe("Kite Mobile");
    expect(cleanBrand("Aero Lite, our")).toBe("Aero Lite");
    expect(cleanBrand("Glow Skincare\nPartnerships")).toBe("Glow Skincare");
    expect(cleanBrand("Dewy Drops")).toBe("Dewy Drops");
    expect(cleanBrand("We")).toBeNull();
  });
  it("the analysis stores and shows the clean brand even when the AI answers with a sloppy one", () => {
    const sloppy = { brand: { value: "Glow Skincare. We", quote: "Glow Skincare. We" } };
    const parsed = { ok: true, signs: [], injections: [], label: "Real deal" as const, confidence: 90, reason: "x", deal: { ...emptyDeal(), ...sloppy } };
    const sig = detectSignals(GLOW, getBrands());
    const a = finalizeAnalysis({ email: GLOW, creator: ME, parsed, sig, source: "live", now: new Date(), brands: getBrands() });
    expect(a.deal.brand.value).toBe("Glow Skincare");
    expect(buildDraft({ email: GLOW, creator: ME, deal: a.deal, label: a.label, settings: USER })).toContain("working with Glow Skincare.");
  });
});
