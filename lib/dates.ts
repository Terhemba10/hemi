/**
 * Date reading. Never guesses: anything vague is marked "approx" and anything unreadable or ambiguous
 * is "none", so the UI can say "Needs checking" instead of inventing a date.
 */
const MONTHS: Record<string, number> = {
  // English
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
  aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
  // Spanish
  enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5, julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9, noviembre: 10, diciembre: 11,
  // French
  janvier: 0, fevrier: 1, mars: 2, avril: 3, mai: 4, juin: 5, juillet: 6, aout: 7, decembre: 11,
  // German
  januar: 0, februar: 1, maerz: 2, marz: 2, juni: 5, juli: 6, oktober: 9, dezember: 11,
  // Portuguese
  janeiro: 0, fevereiro: 1, maio: 4, junho: 5, julho: 6, setembro: 8, outubro: 9, novembro: 10, dezembro: 11,
  // Italian
  gennaio: 0, febbraio: 1, aprile: 3, maggio: 4, giugno: 5, luglio: 6, settembre: 8, ottobre: 9, dicembre: 11,
};
const MONTH_ALT = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Lowercase and strip accents. Same length for normal (precomposed) text, so indexes still line up. */
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const NUM = "(\\d+(?:[.,]\\d+)*)";
const P_ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/;
const P_DAYFIRST = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th|o)?\\.?\\s+(?:de\\s+|of\\s+|d['’]\\s?)?(${MONTH_ALT})\\b(?:,?\\s+(?:de\\s+|del\\s+)?(\\d{4}))?`);
const P_MONTHFIRST = new RegExp(`\\b(${MONTH_ALT})\\b\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`);
const P_VAGUE = new RegExp(`\\b(early|mid|late|end of|beginning of|start of|principios de|mediados de|finales de|fin de|fines de)[- ]?(?:the )?(?:month of )?(${MONTH_ALT})\\b(?:,?\\s+(\\d{4}))?`);
const P_NUMERIC = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/;
const P_NUMERIC_SAFE = /\b(\d{1,2})[/-](\d{1,2})(?:[/.-](\d{2,4}))?\b|\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})\b/;
const P_QUARTER = /\bq([1-4])(?:\s+(\d{4}))?\b/;
const P_MONTHONLY = new RegExp(`\\b(?:in |during |en |durante )?(${MONTH_ALT})\\b(?!\\s*\\d)(?:,?\\s+(\\d{4}))?`);

export type Precision = "exact" | "approx" | "none";
export interface DeadlineReading {
  date: Date | null;
  precision: Precision;
  note?: string;
}

const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d, 23, 59));
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** No year given: take the next time that day comes round (within the last day counts as now). */
function withYear(now: Date, month: number, day: number, year?: number): Date {
  if (year) return utc(year, month, day);
  let d = utc(now.getUTCFullYear(), month, day);
  if (d.getTime() < now.getTime() - 24 * 3600 * 1000) d = utc(now.getUTCFullYear() + 1, month, day);
  return d;
}
const validDay = (y: number, m: number, d: number) => d >= 1 && d <= lastDay(y || 2027, m);

export function parseDeadlineDetailed(text: string | null | undefined, now: Date): DeadlineReading {
  if (!text || !text.trim()) return { date: null, precision: "none" };
  const t = fold(text);
  let m: RegExpMatchArray | null;

  if ((m = t.match(P_ISO))) return { date: utc(+m[1], +m[2] - 1, +m[3]), precision: "exact" };

  if ((m = t.match(P_DAYFIRST)) && validDay(m[3] ? +m[3] : now.getUTCFullYear(), MONTHS[m[2]], +m[1]))
    return { date: withYear(now, MONTHS[m[2]], +m[1], m[3] ? +m[3] : undefined), precision: "exact" };

  if ((m = t.match(P_MONTHFIRST)) && validDay(m[3] ? +m[3] : now.getUTCFullYear(), MONTHS[m[1]], +m[2]))
    return { date: withYear(now, MONTHS[m[1]], +m[2], m[3] ? +m[3] : undefined), precision: "exact" };

  if ((m = t.match(P_VAGUE))) {
    const month = MONTHS[m[2]];
    const base = withYear(now, month, 1, m[3] ? +m[3] : undefined);
    const y = base.getUTCFullYear();
    const which = m[1];
    const day = /^(early|principios|beginning|start)/.test(which) ? 8 : /^(mid|mediados)/.test(which) ? 15 : /^(late|finales|fines)/.test(which) ? 25 : lastDay(y, month);
    return { date: utc(y, month, day), precision: "approx", note: `“${text.trim()}” is not an exact date` };
  }

  if ((m = t.match(P_NUMERIC))) {
    const a = +m[1];
    const b = +m[2];
    const yr = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : undefined;
    let month: number | null = null;
    let day: number | null = null;
    if (a > 12 && b <= 12) [day, month] = [a, b - 1];
    else if (b > 12 && a <= 12) [month, day] = [a - 1, b];
    else if (a === b && a <= 12) [month, day] = [a - 1, b];
    if (month === null || day === null || !validDay(yr ?? now.getUTCFullYear(), month, day))
      return { date: null, precision: "none", note: `“${m[0]}” could be day/month or month/day` };
    return { date: withYear(now, month, day, yr), precision: "exact" };
  }

  if ((m = t.match(P_QUARTER))) {
    const q = +m[1];
    const y = m[2] ? +m[2] : now.getUTCFullYear();
    let d = utc(y, q * 3 - 1, lastDay(y, q * 3 - 1));
    if (!m[2] && d.getTime() < now.getTime()) d = utc(y + 1, q * 3 - 1, lastDay(y + 1, q * 3 - 1));
    return { date: d, precision: "approx", note: `“${text.trim()}” is a quarter, not an exact date` };
  }

  if ((m = t.match(P_MONTHONLY))) {
    const month = MONTHS[m[1]];
    const y = withYear(now, month, 1, m[2] ? +m[2] : undefined).getUTCFullYear();
    return { date: utc(y, month, lastDay(y, month)), precision: "approx", note: `“${text.trim()}” gives only a month` };
  }

  const wd = WEEKDAYS.findIndex((w) => new RegExp(`\\b${w}\\b`).test(t));
  if (wd >= 0) {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() + ((wd - d.getUTCDay() + 7) % 7 || 7));
    d.setUTCHours(23, 59, 0, 0);
    return { date: d, precision: "exact" };
  }
  return { date: null, precision: "none", note: `Could not read “${text.trim()}” as a date` };
}

/** Date for scoring (exact or approximate). Null when unreadable. Use parseDeadlineDetailed to know how sure it is. */
export function parseDeadline(text: string | null | undefined, now: Date): Date | null {
  return parseDeadlineDetailed(text, now).date;
}

/** Finds date-looking phrases inside email text, in order of appearance (original text, not accent-stripped). */
export function findDateExpressions(text: string): { text: string; index: number }[] {
  const t = fold(text);
  const out: { text: string; index: number }[] = [];
  for (const re of [P_ISO, P_DAYFIRST, P_MONTHFIRST, P_VAGUE, P_NUMERIC_SAFE, P_QUARTER]) {
    const g = new RegExp(re.source, "g");
    for (const m of t.matchAll(g)) out.push({ text: text.slice(m.index!, m.index! + m[0].length), index: m.index! });
  }
  out.sort((a, b) => a.index - b.index);
  // drop matches nested inside an earlier, longer one
  return out.filter((x, i) => !out.slice(0, i).some((p) => x.index >= p.index && x.index < p.index + p.text.length));
}

/** Kept for older callers: English "Month D" matcher. */
export const DATE_RE = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i;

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
