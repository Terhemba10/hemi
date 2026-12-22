import { describe, expect, it } from "vitest";
import brands from "@/data/brands.json";
import creators from "@/data/creators.json";
import emails from "@/data/emails.json";
import demo from "@/data/demo-results.json";
import { analyzeUnjudged } from "@/lib/pipeline";
import { detectSignals } from "@/lib/signals";
import type { Brand, Creator, Email } from "@/lib/types";
import { upfrontPayment } from "@/lib/upfront";

const mk = (body: string, subject = "About your sponsorship"): Email => ({ id: "p-t", pasted: true, creatorId: "c1", from: { name: "Pay Desk", address: "desk@brandco.example" }, subject, body, attachments: [], receivedAt: "2026-12-18T10:00:00Z" }) as unknown as Email;
const run = (body: string, subject?: string) => analyzeUnjudged(mk(body, subject), creators[0] as Creator, brands as Brand[], new Date("2026-12-18T12:00:00Z"));
const flagged = (body: string, subject?: string) => detectSignals(mk(body, subject), brands as Brand[]).signs.some((s) => s.code === "creator-payment");

const SCAMS: [string, string][] = [
  ["the $150 / $5,000 / 24 hours email", "Pay a $150 processing fee within 24 hours to release your $5,000."],
  ["send a clearance fee to receive", "To receive your sponsorship payment, send a $99 clearance fee today."],
  ["refundable fee, you must", "You must pay a refundable account verification and payment processing fee before we release your funds."],
  ["passive: fee is required", "A $50 activation fee is required before we can release your prize."],
  ["passive: there is a fee to claim", "Your package is waiting. There is a small customs fee of £12 to claim it."],
  ["please transfer a tax", "Congratulations on your prize! Please transfer the tax of €200 so the winnings can be released."],
  ["gift cards", "To unlock your sponsorship, buy two $100 gift cards and email us the codes."],
  ["crypto", "Your payout of $8,000 is ready. First send 0.05 BTC to this wallet to activate the transfer."],
  ["wire transfer", "To secure the campaign contract, kindly wire $300 to our finance desk."],
  ["shipping for free product", "We are sending you a free PR package. Just pay $15 shipping to receive it."],
  ["insurance deposit", "You need to send a refundable insurance deposit of 250 dollars to receive the funds."],
  ["by paying", "You can collect your reward by paying a one-time registration fee."],
  ["currency words", "Please pay 45000 naira processing fee to claim your sponsorship money."],
  ["release fee in subject", "Pay the release fee to get your $2,000 payment"],
  ["wire the remainder", "Your $3,000 cheque for the campaign is coming. Please wire the remaining $1,500 to our photographer."],
  ["joined with and", "Please deposit the campaign cheque and wire the remaining $1,500 to our photographer."],
  ["once you pay", "We will release your $5,000 once you pay the $150 handling charge."],
  ["hard-wrapped line", "To claim your payment of $3,000 you have to\npay a processing fee of $120 first."],
];

const NORMAL: [string, string][] = [
  ["brand pays on approval", "We will pay $1,500 for one Reel, 50% upfront and the rest after the post goes live."],
  ["brand covers fees", "Our budget is $900. We cover all platform fees and shipping, so there is nothing for you to pay."],
  ["agency fee mentioned", "The rate is $2,000. Our agency fee of 15% is deducted on our side and does not change your payment."],
  ["platform fee we cover", "Payment goes through our platform; the platform fee is covered by us and you receive the full $800."],
  ["asks for invoice", "Please send your invoice for the $1,200 campaign fee and we will pay within 30 days."],
  ["asks for rate", "We love your videos. Please send us your rate and fee for two posts in March."],
  ["asks for shipping address", "Please send your shipping address so we can deliver the product package for the campaign."],
  ["deposit from brand", "We can send a 30% deposit of $600 on signature of the contract."],
  ["creator invoice deposit", "Send us the invoice for the deposit when you are ready and our finance team will pay it."],
  ["send the draft", "Please send the draft video by Friday for our $500 campaign."],
  ["payment terms", "Payment of $1,000 is due within 30 days after delivery of the content."],
  ["never ask you to pay", "Note that we will never ask you to pay any fee to join this $400 partnership."],
  ["no fee", "There is no application fee for our ambassador program, which pays $300 per month."],
  ["own taxes", "Creators are responsible for their own taxes on the $700 payment."],
  ["gift card as a thank you", "As a thank you we will send you a $50 gift card on top of the campaign payment."],
  ["pay attention", "Please pay attention to the usage terms in the contract; the fee is $1,100."],
  ["transfer files", "Can you transfer the raw files after the campaign? The budget is $950."],
];

describe("upfront payment demanded to release or receive money is a Scam", () => {
  it.each(SCAMS)("flags: %s", (_name, body) => {
    expect(flagged(body)).toBe(true);
    const a = run(body);
    expect(a.label).toBe("Scam");
    expect(a.draft ?? "").toBe("");
    expect(a.signs.some((s) => s.severity === "high" && s.code === "creator-payment")).toBe(true);
  });
  it("needs both halves: a demand with nothing promised in return is not enough", () => {
    expect(upfrontPayment("Parking", "Please pay the fee at the desk.")).toBeNull();
  });
  it("a single word is not enough", () => {
    for (const w of ["fee", "deposit", "gift cards", "pay", "processing"]) expect(flagged(`Let us talk about the ${w} for this campaign.`), w).toBe(false);
  });
  it("evidence is the demanding sentence, cut on a word boundary", () => {
    const s = detectSignals(mk("Hello there. Pay a $150 processing fee within 24 hours to release your $5,000. Thanks."), brands as Brand[]).signs.find((x) => x.code === "creator-payment")!;
    expect(s.evidence).toBe("Pay a $150 processing fee within 24 hours to release your $5,000.");
  });
});

describe("normal brand emails are not flagged", () => {
  it.each(NORMAL)("leaves alone: %s", (_name, body) => {
    expect(flagged(body)).toBe(false);
    expect(run(body).label).not.toBe("Scam");
  });
  it("no sample email that is not a scam is flagged, and every sample payment scam still is", () => {
    const expected = Object.fromEntries((demo as unknown as { emailId: string; label: string; signs?: { code: string }[] }[]).map((r) => [r.emailId, r]));
    let checked = 0;
    for (const e of emails as unknown as Email[]) {
      const hit = detectSignals(e, brands as Brand[]).signs.some((s) => s.code === "creator-payment");
      const saved = expected[e.id];
      if (saved) {
        checked++;
        if (saved.label !== "Scam") expect(hit, `${e.id} (${saved.label})`).toBe(false);
        if (saved.signs?.some((s) => s.code === "creator-payment")) expect(hit, `${e.id} lost its payment sign`).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
