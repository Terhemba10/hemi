import { missingFields } from "./parse";
import type { Creator, Deal, DealFieldKey, Email, Label, Settings } from "./types";

const ASK: Record<DealFieldKey, string> = {
  brand: "which brand or company this is for",
  contact: "who we should direct follow-ups to",
  budget: "the budget or fee for this campaign",
  deliverables: "exactly what content you'd like (formats and quantities)",
  deadline: "your timeline and posting deadline",
  usageRights: "usage rights (where the content will run, for how long, and whether it will be used as paid ads)",
};

/**
 * Reply for emails that ask for bank or tax paperwork. It shares NO financial details
 * (no bank, tax, ID or address data) and asks the sender to prove the company is real first.
 * Always a fixed template, even in live mode, so no AI can slip details in.
 */
export function buildCheckingDraft(opts: { email: Email; creator: Creator; deal: Deal; settings: Settings }): string {
  const { email, creator, deal, settings } = opts;
  const first = (deal.contact.value ?? email.from.name).split(" ")[0] || "there";
  const topic = deal.brand.value ? `the ${deal.brand.value} collaboration` : "this collaboration";
  return [
    `Hi ${first},`,
    "",
    `Thanks for getting in touch about ${topic}. ${creator.name} is interested, and we'd like to move forward carefully.`,
    "",
    "Before we share any paperwork or financial or tax details, could you help us verify the company:",
    "- the full legal company name and registered business address",
    "- your company website and a work email address we can confirm there",
    "- a contact we can call or video-chat with to confirm the details",
    "- the written agreement or brief, so we can review it first",
    "",
    "Once we've confirmed these, we'll come back to you about next steps and how payment and paperwork will be handled.",
    "",
    "Nothing is confirmed until we've agreed everything in writing.",
    "",
    "Best,",
    settings.managerName,
    settings.signature,
  ].join("\n").trim();
}

/** Plain-template reply used in demo mode and as a fallback. Never promises anything. */
export function buildDraft(opts: { email: Email; creator: Creator; deal: Deal; label: Label; settings: Settings }): string | null {
  const { email, creator, deal, label, settings } = opts;
  if (label === "Needs checking") return buildCheckingDraft({ email, creator, deal, settings });
  if (label !== "Real deal" && label !== "Unclear") return null; // never draft replies to scams or spam
  const first = (deal.contact.value ?? email.from.name).split(" ")[0] || "there";
  const missing = missingFields(deal).filter((k) => k !== "contact" && !(label === "Real deal" && k === "brand"));
  const topic = deal.brand.value ? `working with ${deal.brand.value}` : "a possible collaboration";
  const lines = [`Hi ${first},`, "", `Thanks for reaching out. ${creator.name} would be happy to hear more about ${topic}.`, ""];
  if (missing.length) {
    lines.push("So we can take this to them properly, could you send over:");
    for (const k of missing) lines.push(`- ${ASK[k]}`);
    lines.push("");
  } else {
    lines.push("The details you shared are really clear. We'll check availability and come back to you shortly with next steps.", "");
  }
  lines.push("Nothing is confirmed until we've agreed everything in writing, but we're looking forward to hearing back.", "", "Best,", settings.managerName, settings.signature);
  return lines.join("\n").trim();
}
