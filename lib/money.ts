/** First dollar amount in a string, as a number (handles $4,500 and $2k). */
export function parseMoney(text: string | null | undefined): number | null {
  if (!text) return null;
  const m = text.match(/\$\s?(\d[\d,]*(?:\.\d+)?)\s?([kK])?/);
  if (!m) return null;
  let n = parseFloat(m[1].replace(/,/g, ""));
  if (m[2]) n *= 1000;
  return Number.isFinite(n) ? n : null;
}

export function formatMoney(n: number): string {
  return "$" + Math.round(n).toLocaleString("en-US");
}
