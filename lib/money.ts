/**
 * Reads money amounts WITHOUT converting currencies. Hemi has no exchange rates and never invents one.
 */
export type Currency = "USD" | "EUR" | "GBP";
export interface Amount {
  amount: number;
  currency: Currency;
  /** The text that was read, e.g. "800 €". */
  raw: string;
  /** True for ranges like "$3k-$5k": the first number is used. */
  range: boolean;
}

const WORD: Record<string, Currency> = { usd: "USD", dollar: "USD", dollars: "USD", eur: "EUR", euro: "EUR", euros: "EUR", gbp: "GBP", pound: "GBP", pounds: "GBP" };
const SYM: Record<string, Currency> = { $: "USD", "€": "EUR", "£": "GBP" };
const NUM = "\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?";
const PREFIX = new RegExp(`([$€£])\\s?(${NUM})\\s?(k\\b)?`, "i");
const SUFFIX = new RegExp(`(${NUM})\\s?(k)?\\s?(€|£|\\$|\\busd\\b|\\beur\\b|\\bgbp\\b|\\beuros?\\b|\\bdollars?\\b|\\bpounds?\\b)`, "i");
const RANGE_AFTER = new RegExp(`^\\s*(?:-|–|—|to)\\s*[$€£]?\\s?(?:${NUM})`, "i");

/** "1.500,00" -> 1500, "1,500.50" -> 1500.5, "1,500" -> 1500, "12,5" -> 12.5 */
export function toNumber(tok: string): number {
  const hasDot = tok.includes(".");
  const hasComma = tok.includes(",");
  if (hasDot && hasComma) {
    const decimal = tok.lastIndexOf(".") > tok.lastIndexOf(",") ? "." : ",";
    return parseFloat(tok.split(decimal === "." ? "," : ".").join("").replace(decimal, "."));
  }
  if (hasDot || hasComma) {
    const sep = hasDot ? "." : ",";
    const parts = tok.split(sep);
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) return parseFloat(parts.join(""));
    return parseFloat(parts.join("."));
  }
  return parseFloat(tok);
}

export function parseAmount(text: string | null | undefined): Amount | null {
  if (!text) return null;
  const a = text.match(PREFIX);
  const b = text.match(SUFFIX);
  const pick = a && b ? (a.index! <= b.index! ? "a" : "b") : a ? "a" : b ? "b" : null;
  if (!pick) return null;
  const m = pick === "a" ? a! : b!;
  const tok = pick === "a" ? m[2] : m[1];
  const k = pick === "a" ? m[3] : m[2];
  const cur = pick === "a" ? SYM[m[1]] : (SYM[m[3]] ?? WORD[m[3].toLowerCase()]);
  let n = toNumber(tok);
  if (k) n *= 1000;
  if (!Number.isFinite(n) || !cur) return null;
  const rest = text.slice(m.index! + m[0].length);
  return { amount: n, currency: cur, raw: m[0].trim(), range: RANGE_AFTER.test(rest) };
}

/** USD amount as a number; null for any other currency (no conversion). */
export function parseMoney(text: string | null | undefined): number | null {
  const a = parseAmount(text);
  return a && a.currency === "USD" ? a.amount : null;
}

export function formatMoney(n: number): string {
  return "$" + Math.round(n).toLocaleString("en-US");
}
