import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { getBrands, getCreator } from "../lib/data";
import { analyzeOffline } from "../lib/pipeline";
import { CLASSIFY_SYSTEM } from "../lib/prompts";
import { DEFAULT_SETTINGS } from "../lib/settings-default";
import { detectSignals } from "../lib/signals";
import type { Email } from "../lib/types";

const mail = (body: string, subject = "Collaboration", address = "team@brightco-media.example"): Email => ({
  id: "c1", creatorId: "maya", from: { name: "Team", address }, replyTo: null, subject, receivedAt: "2026-12-17T10:00:00Z", attachments: [], body,
});
const codes = (e: Email) => detectSignals(e, getBrands()).signs.map((s) => s.code);
const label = (e: Email) => analyzeOffline(e, getCreator("maya")!, getBrands(), DEFAULT_SETTINGS, new Date("2026-12-18")).label;

const SCAMS = [
  "Please send us your Instagram password so we can set up the campaign.",
  "Verify your password at the link below to receive your payment.",
  "Kindly confirm your login details to unlock the offer.",
  "Reply with the 6-digit code we just sent to your phone.",
  "Enter your account credentials on our partner portal today.",
  "We need your username and password to add you to the brand program.",
  "Your password is required to release the funds.",
  "Log in here to verify your identity or your page will be removed.",
  "To keep your page, confirm your creator account now.",
  "Share your wallet recovery phrase to receive the tokens.",
  "Paste the seed phrase into the form to claim your reward.",
  "DM us the verification code so we can finish the onboarding.",
  "What is your TikTok password? Our editor will upload the video for you.",
  "Submit your sign-in information before Friday.",
  "Can you forward the one-time code you received?",
  "If you do not enter your password today, your page will be deleted.",
  "Don't delay, send your login details now.",
];

const HARMLESS = [
  "The campaign brief is attached as a password-protected PDF.",
  "The deck is password-protected. The password is GLOW2026.",
  "Here is a shared link to the moodboard, password: spring24.",
  "Please enter the password SUMMER to view the brief.",
  "We will send the password for the zip file in a separate email.",
  "Our rate card folder is password protected for confidentiality.",
  "Use the passcode 4411 to join our Zoom briefing.",
  "I've shared a password-protected link to last season's edits.",
  "We will never ask for your password or login details.",
  "Please do not send us any passwords; a media kit is enough.",
  "The product page is password-protected until launch day.",
  "Open the protected spreadsheet with the password in my last message.",
  "No password or sign-up is needed to view the brief.",
  "Can you confirm your account manager and your handle?",
];

const offer = (line: string) => `Hi Maya,\n\nWe're Brightco and we'd love 1 Instagram reel. Budget: $900. Deadline: 14 March.\n\n${line}\n\nBest,\nSam`;

describe("the published test results", () => {
  const data = JSON.parse(fs.readFileSync("data/eval-results.json", "utf8"));
  const expected: { id: string; label: string }[] = JSON.parse(fs.readFileSync("data/eval-expected.json", "utf8"));
  it("score themselves against the unchanged expected labels and keep the first blind score", () => {
    for (const r of data.results) expect(r.expected, r.id).toBe(expected.find((e) => e.id === r.id)!.label);
    const right = data.results.filter((r: { got: string; acceptable: string[] }) => r.acceptable.includes(r.got)).length;
    expect(data.labelScore).toBe(`${right}/${data.results.length}`);
    expect(data.blind.labelScore).toBe("14/15");
    expect(fs.readFileSync("README.md", "utf8")).toContain(`${right} of ${data.results.length}`);
  });
});

describe("a request for the reader's password or login", () => {
  it.each(SCAMS)("is a scam: %s", (line) => {
    const e = mail(offer(line));
    expect(codes(e)).toContain("credentials");
    expect(label(e)).toBe("Scam");
  });
  it.each(HARMLESS)("is not raised by a mention: %s", (line) => {
    const e = mail(offer(line));
    expect(codes(e)).not.toContain("credentials");
    expect(label(e)).not.toBe("Scam");
  });
  it("tells the AI that a protected file is not a request for credentials", () => {
    expect(CLASSIFY_SYSTEM).toContain("is NOT a scam sign by itself");
  });
  it("is found in the subject line too", () => {
    expect(codes(mail("See the link.", "Verify your password now"))).toContain("credentials");
  });
  it("does not treat a shared link carrying a password as a login page", () => {
    const e = mail(offer("Brief: https://brightco-media.example/brief?password=GLOW"));
    expect(codes(e)).not.toContain("risky-link");
    expect(codes(mail(offer("Fix it: https://brightco-media.example/reset-password")))).toContain("risky-link");
  });
});
