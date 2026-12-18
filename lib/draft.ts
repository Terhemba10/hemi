import type { Creator, Deal, Email, Label, Settings } from "./types";

/**
 * Reply drafts. They are written in the FIRST PERSON as the creator ("I", "my"), are always built from a fixed template
 * (no AI writes them, so nothing can be promised or leaked), and are signed exactly once with the user's name.
 *
 * A draft never agrees to a rate, a date or availability, never claims availability, and never contains sensitive details.
 */

const FREE_MAIL = /@(gmail|googlemail|yahoo|outlook|hotmail|live|icloud|aol|proton(?:mail)?|gmx|mail|zoho)\./i;

/** "Best," + the name, once. The saved signature line is added only if it adds something beyond the name. */
export function signOff(settings: Settings): string[] {
  const name = settings.managerName.trim();
  let extra = settings.signature.trim();
  const lower = extra.toLowerCase();
  if (lower === name.toLowerCase()) extra = "";
  else if (lower.startsWith(name.toLowerCase())) extra = extra.slice(name.length).replace(/^[\s,–—-]+/, ""); // "Name, Role" -> just "Role"
  else if (lower.includes(name.toLowerCase())) extra = ""; // the name is already in it: never print it twice
  return ["Best,", name, extra].filter(Boolean);
}

const firstName = (email: Email, deal: Deal) => ((deal.contact.value ?? email.from.name).split(/\s+/)[0] || "").replace(/[^\p{L}'’-]/gu, "") || "there";
/** A brand name safe to put in a sentence: cut at the first sentence end ("Glow Skincare. We love…" -> "Glow Skincare"), no links, short. */
export function cleanBrand(v: string | null): string | null {
  if (!v) return null;
  const b = v.split(/[.!?;:\n]\s|[.!?;:\n]$/)[0].replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").replace(/[.,;:!?\s]+$/, "").trim();
  return b.length >= 2 && b.length <= 40 ? b : null;
}
const hasYear = (s: string | null) => !!s && /\b(19|20)\d{2}\b/.test(s);
const hasDuration = (s: string | null) => !!s && /\b(\d+|one|two|three|six|twelve)\s*[- ]?(day|week|month|year)s?\b|perpetu|in perpetuity|lifetime|forever/i.test(s);
const addressMissing = (a: string) => !a || /\.invalid$/i.test(a) || !/@/.test(a);

/** What this draft asks the sender for. Exported so tests (and the UI, later) can see it. */
export function requestedDetails(email: Email, deal: Deal): string[] {
  const asks: string[] = [];
  if (!cleanBrand(deal.brand.value)) asks.push("which brand or company this is for");
  if (!deal.budget.value) asks.push("the fee or budget for this campaign");
  if (!deal.deliverables.value) asks.push("exactly what content you'd like (formats and quantities)");
  asks.push("the contract and payment terms (the fee, how and when I would be paid)");
  if (!deal.usageRights.value) asks.push("how the content may be used, and for how long");
  else if (!hasDuration(deal.usageRights.value)) asks.push("how long the usage rights last");
  asks.push("the number of revision or approval rounds included");
  if (!deal.deadline.value) asks.push("the full posting date, including the year");
  else if (!hasYear(deal.deadline.value)) asks.push("the full posting date, including the year");
  if (addressMissing(email.from.address)) asks.push("your confirmed work email address");
  else if (FREE_MAIL.test(email.from.address)) asks.push("an email address on the company's own domain, so I can confirm who I'm replying to");
  return asks;
}

/**
 * Reply for emails that ask for bank or tax paperwork. It shares NO financial details
 * (no bank, tax, ID or address data) and asks the sender to prove the company is real first.
 */
export function buildCheckingDraft(opts: { email: Email; creator: Creator; deal: Deal; settings: Settings }): string {
  const { email, deal, settings } = opts;
  const topic = cleanBrand(deal.brand.value) ? `the ${cleanBrand(deal.brand.value)} collaboration` : "this collaboration";
  return [
    `Hi ${firstName(email, deal)},`,
    "",
    `Thank you for getting in touch about ${topic}. I'm interested, and I'd like to move forward carefully.`,
    "",
    "Before I share any paperwork or financial or tax details, could you help me verify the company:",
    "- the full legal company name and registered business address",
    "- your company website and a work email address I can confirm there",
    "- a contact I can call or video-chat with to confirm the details",
    "- the written agreement or brief, so I can review it first",
    "",
    "Once I've confirmed these, I'll come back to you about next steps and how payment and paperwork will be handled.",
    "",
    "Nothing is confirmed until we've agreed everything in writing.",
    "",
    ...signOff(settings),
  ].join("\n").trim();
}

/** Brand-deal reply (also used for "Unclear"). Thanks the sender, shows interest, asks for what is missing, commits to nothing. */
export function buildDraft(opts: { email: Email; creator: Creator; deal: Deal; label: Label; settings: Settings }): string | null {
  const { email, creator, deal, label, settings } = opts;
  if (label === "Needs checking") return buildCheckingDraft({ email, creator, deal, settings });
  if (label !== "Real deal" && label !== "Unclear") return null; // never draft replies to scams or spam
  const brand = cleanBrand(deal.brand.value);
  const topic = brand ? ` about working with ${brand}` : "";
  const lines = [`Hi ${firstName(email, deal)},`, "", `Thank you for reaching out${topic}. I'm interested in the collaboration and would love to learn more.`, "", "Before I can take this further, could you please send:"];
  for (const k of requestedDetails(email, deal)) lines.push(`- ${k}`);
  lines.push("", "Nothing is confirmed until we've agreed everything in writing. I'll come back to you once I have these details.", "", ...signOff(settings));
  return lines.join("\n").trim();
}
