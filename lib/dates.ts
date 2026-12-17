const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export const DATE_RE =
  /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i;

/**
 * Turns a deadline phrase ("January 12, 2027", "December 22", "Friday") into a date.
 * Returns null when the text has no date we can read. Never guesses.
 */
export function parseDeadline(text: string | null | undefined, now: Date): Date | null {
  if (!text) return null;
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3], 23, 59));
  const m = text.match(DATE_RE);
  if (m) {
    const month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    const day = +m[2];
    let year = m[3] ? +m[3] : now.getUTCFullYear();
    let d = new Date(Date.UTC(year, month, day, 23, 59));
    if (!m[3] && d.getTime() < now.getTime() - 24 * 3600 * 1000) d = new Date(Date.UTC(year + 1, month, day, 23, 59));
    return d;
  }
  const wd = WEEKDAYS.findIndex((w) => new RegExp(`\\b${w}\\b`, "i").test(text));
  if (wd >= 0) {
    const d = new Date(now);
    const diff = (wd - d.getUTCDay() + 7) % 7 || 7;
    d.setUTCDate(d.getUTCDate() + diff);
    d.setUTCHours(23, 59, 0, 0);
    return d;
  }
  return null;
}

export function formatWaited(receivedAt: string, now: Date): string {
  const h = Math.max(0, (now.getTime() - new Date(receivedAt).getTime()) / 36e5);
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`;
  if (h < 24) return `${Math.floor(h)}h`;
  const d = Math.floor(h / 24);
  const rem = Math.floor(h - d * 24);
  return rem ? `${d}d ${rem}h` : `${d}d`;
}

export function hoursBetween(from: string, now: Date): number {
  return Math.max(0, (now.getTime() - new Date(from).getTime()) / 36e5);
}
