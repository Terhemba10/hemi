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

/** Plain-template reply used in demo mode and as a fallback. Never promises anything. */
export function buildDraft(opts: { email: Email; creator: Creator; deal: Deal; label: Label; settings: Settings }): string | null {
  const { email, creator, deal, label, settings } = opts;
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
