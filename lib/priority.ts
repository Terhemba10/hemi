import { formatWaited, hoursBetween, parseDeadline } from "./dates";
import { dealChecks, type FieldCheck } from "./checks";
import { formatMoney, parseAmount } from "./money";
import type { Analysis, Email } from "./types";

export interface PriorityRow {
  email: Email;
  analysis: Analysis;
  score: number;
  tier: "Hot" | "Soon" | "Normal";
  waited: string;
  hoursWaited: number;
  daysToDeadline: number | null;
  /** US-dollar budget used for ranking. Null when there is none or it is in another currency (never converted). */
  budget: number | null;
  /** Things Hemi was not sure how to read. Shown as "Needs checking". */
  checks: FieldCheck[];
  why: string[];
}

/** Urgency (deadline + waiting, up to 60) plus value (budget, up to 40). */
export function scoreDeal(email: Email, a: Analysis, now: Date): PriorityRow {
  const hoursWaited = hoursBetween(email.receivedAt, now);
  const due = parseDeadline(a.deal.deadline.value, now);
  const days = due ? (due.getTime() - now.getTime()) / 864e5 : null;
  const amount = parseAmount(a.deal.budget.value);
  const budget = amount && amount.currency === "USD" ? amount.amount : null;
  const checks = dealChecks(a.deal, now);

  let urgency = 6;
  if (days !== null) urgency = days < 0 ? 6 : days <= 2 ? 45 : days <= 5 ? 38 : days <= 10 ? 28 : days <= 20 ? 18 : days <= 45 ? 10 : 5;
  urgency += Math.min(hoursWaited / 72, 1) * 15;
  const value = budget ? 40 * Math.sqrt(Math.min(budget, 12000) / 12000) : 0;
  const score = Math.round(urgency + value);

  const why: string[] = [];
  if (days !== null) why.push(days < 0 ? "Deadline has passed" : days < 1 ? "Deadline today" : `Deadline in ${Math.ceil(days)} day${Math.ceil(days) === 1 ? "" : "s"}`);
  else why.push("No deadline stated");
  why.push(budget ? formatMoney(budget) + (amount?.range ? " (low end)" : "") : amount ? `${amount.raw} (not converted)` : "No fee stated");
  if (checks.some((c) => c.field === "deadline")) why.push("Deadline needs checking");
  why.push(`Waiting ${formatWaited(email.receivedAt, now)}`);

  return { email, analysis: a, score, tier: score >= 70 ? "Hot" : score >= 48 ? "Soon" : "Normal", waited: formatWaited(email.receivedAt, now), hoursWaited, daysToDeadline: days, budget, checks, why };
}

export function rankDeals(items: { email: Email; analysis: Analysis }[], now: Date | ((e: Email) => Date)): PriorityRow[] {
  return items
    .filter((i) => i.analysis.label === "Real deal")
    .map((i) => scoreDeal(i.email, i.analysis, typeof now === "function" ? now(i.email) : now))
    .sort((a, b) => b.score - a.score);
}
