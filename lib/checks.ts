/**
 * "Needs checking" marks on deal values. When Hemi is not sure how to read an amount or a date,
 * it says so instead of guessing. No currency is ever converted.
 */
import { parseDeadlineDetailed } from "./dates";
import { parseAmount } from "./money";
import type { Deal } from "./types";

export interface FieldCheck {
  field: "budget" | "deadline";
  message: string;
}

export function dealChecks(deal: Deal, now: Date): FieldCheck[] {
  const out: FieldCheck[] = [];
  if (deal.budget.value) {
    const a = parseAmount(deal.budget.value);
    if (!a) {
      if (!/commission|gift|product|free|barter/i.test(deal.budget.value)) out.push({ field: "budget", message: "Amount not understood. Check it in the email." });
    } else if (a.currency !== "USD") out.push({ field: "budget", message: `In ${a.currency}. Hemi does not convert currencies, so it is not counted in totals or priority.` });
    else if (a.range) out.push({ field: "budget", message: "A range. Priority uses the lower end." });
  }
  if (deal.deadline.value) {
    const d = parseDeadlineDetailed(deal.deadline.value, now);
    if (d.precision === "none") out.push({ field: "deadline", message: d.note ?? "Date not understood. Check it in the email." });
    else if (d.precision === "approx") out.push({ field: "deadline", message: `${d.note ?? "Not an exact date"}. Priority uses ${d.date!.toISOString().slice(0, 10)} as an estimate.` });
  }
  return out;
}
