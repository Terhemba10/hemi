/**
 * Free mode: strip obvious personal data before text leaves for Gemini, then put it back in the result.
 * Handles email addresses (the domain stays, because it is needed to spot lookalike domains), phone numbers
 * and long digit strings (account / card numbers). It is a best-effort filter, not a guarantee.
 */
export interface Redactor {
  redact(text: string): string;
  restore(text: string): string;
  /** Restore inside a JSON text: originals are JSON-escaped so the JSON stays valid. */
  restoreJson(text: string): string;
  count(): number;
}

const EMAIL = /([A-Za-z0-9._%+-]+)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const NUMBER = /(?<![\w$€£])\+?\(?\d[\d\s().-]{6,}\d(?!\w)/g;

export function makeRedactor(): Redactor {
  const map = new Map<string, string>();
  const seen = new Map<string, string>();
  let n = 0;
  const ph = (kind: string, original: string) => {
    const k = kind + "\0" + original;
    const hit = seen.get(k);
    if (hit) return hit;
    const p = `[${kind}_${++n}]`;
    map.set(p, original);
    seen.set(k, p);
    return p;
  };
  const redact = (text: string) =>
    text
      .replace(EMAIL, (_m, local: string, domain: string) => `${ph("EMAIL", local)}@${domain}`)
      .replace(NUMBER, (m) => {
        const digits = m.replace(/\D/g, "").length;
        if (digits < 9) return m;
        if (/^\d{4}-\d{2}-\d{2}/.test(m.trim())) return m; // a date, not a number to hide
        return ph(/^\+|\(/.test(m.trim()) ? "PHONE" : "NUMBER", m);
      });
  const restoreWith = (text: string, esc: (s: string) => string) => {
    let out = text;
    for (const [p, o] of map) out = out.split(p).join(esc(o));
    return out;
  };
  return {
    redact,
    restore: (t) => restoreWith(t, (s) => s),
    restoreJson: (t) => restoreWith(t, (s) => JSON.stringify(s).slice(1, -1)),
    count: () => map.size,
  };
}
