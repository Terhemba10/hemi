import { formatWaited, hoursBetween, parseDeadline } from "./dates";
import { formatMoney, parseMoney } from "./money";
import type { Analysis, Email } from "./types";

export interface PriorityRow {
  email: Email;
  analysis: Analysis;
  score: number;
  tier: "Hot" | "Soon" | "Normal";
  waited: string;
  hoursWaited: number;
  daysToDeadline: number | null;
  budget: number | null;
  why: string[];
}

/** Urgency (deadline + waiting, up to 60) plus value (budget, up to 40). */
export function scoreDeal(email: Email, a: Analysis, now: Date): PriorityRow {
  const hoursWaited = hoursBetween(email.receivedAt, now);
  const due = parseDeadline(a.deal.deadline.value, now);
  const days = due ? (due.getTime() - now.getTime()) / 864e5 : null;
  const budget = parseMoney(a.deal.budget.value);

  let urgency = 6;
  if (days !== null) urgency = days <= 2 ? 45 : days <= 5 ? 38 : days <= 10 ? 28 : days <= 20 ? 18 : days <= 45 ? 10 : 5;
  urgency += Math.min(hoursWaited / 72, 1) * 15;
  const value = budget ? 40 * Math.sqrt(Math.min(budget, 12000) / 12000) : 0;
  const score = Math.round(urgency + value);

  const why: string[] = [];
  if (days !== null) why.push(days < 1 ? "Deadline today" : `Deadline in ${Math.ceil(days)} day${Math.ceil(days) === 1 ? "" : "s"}`);
  else why.push("No deadline stated");
  why.push(budget ? formatMoney(budget) : "No fee stated");
  why.push(`Waiting ${formatWaited(email.receivedAt, now)}`);

  return { email, analysis: a, score, tier: score >= 70 ? "Hot" : score >= 48 ? "Soon" : "Normal", waited: formatWaited(email.receivedAt, now), hoursWaited, daysToDeadline: days, budget, why };
}

export function rankDeals(items: { email: Email; analysis: Analysis }[], now: Date): PriorityRow[] {
  return items
    .filter((i) => i.analysis.label === "Real deal")
    .map((i) => scoreDeal(i.email, i.analysis, now))
    .sort((a, b) => b.score - a.score);
}
