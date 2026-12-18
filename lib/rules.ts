/**
 * Offline analyzer ("demo rules"). Used in demo mode and as a fallback when the
 * AI is unavailable. It reads only the email text.
 */
import { DATE_RE, findDateExpressions } from "./dates";
import { parseAmount } from "./money";
import { ASK_CODES, domainOf, registrable, wordClip, type SignalResult } from "./signals";
import { emptyDeal, type ParsedClassification } from "./parse";
import type { Brand, Deal, Email } from "./types";

const sentences = (t: string) => t.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
const labeled = (body: string, names: string[]) => {
  const m = body.match(new RegExp(`^\\s*(?:${names.join("|")})\\s*:\\s*(.+)$`, "im"));
  return m ? m[1].trim() : null;
};

const DELIV_NOUN = "(?:reels?|stories|story|videos?|posts?|tiktoks?|shorts?|segments?|reviews?)";
const DELIV_RE = new RegExp(`(?<![\\d,$.])\\b(?:\\d+|one|two|three|four|five|an?)\\s+(?:[A-Za-z0-9-]+\\s+){0,3}${DELIV_NOUN}\\b`, "gi");

function extractDeliverables(body: string): string | null {
  const line = labeled(body, ["deliverables?"]);
  if (line) return line;
  const matches = [...body.matchAll(DELIV_RE)];
  if (!matches.length) return null;
  const first = matches[0];
  const start = first.index!;
  let end = start + first[0].length;
  for (const m of matches.slice(1)) {
    const gap = body.slice(end, m.index!);
    if (gap.length <= 12 && /^\s*(,|and|plus|\+|&)\s*$/i.test(gap)) end = m.index! + m[0].length;
    else break;
  }
  return body.slice(start, end);
}

/** Budget that is stated clearly: a labelled line ("Budget: ...") or a commission-only offer. Used to repair AI answers. */
export function extractBudgetStrict(body: string): { value: string; quote: string } | null {
  const line = labeled(body, ["budget", "fee", "offer", "compensation", "rate"]);
  if (line && /\$\s?\d/.test(line)) {
    const money = line.match(/(?:\b(?:CA|AU|NZ|HK|SG|US|C|A|S)(?=\$))?\$\s?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s?[kK]\b)?(?:\s+flat fee)?/);
    if (money) return { value: money[0].trim(), quote: money[0].trim() };
  }
  const c = body.match(/\d+%\s+(?:affiliate\s+)?commission/i);
  if (c) return { value: `No flat fee, ${c[0]}`, quote: c[0] };
  return null;
}

function extractBudget(body: string): { value: string; quote: string } | null {
  const strict = extractBudgetStrict(body);
  if (strict && !/^No flat fee/.test(strict.value)) return strict;
  const m = body.match(/(?:\b(?:CA|AU|NZ|HK|SG|US|C|A|S)(?=\$))?\$\s?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s?[kK]\b)?/);
  if (m) return { value: m[0].trim(), quote: m[0].trim() };
  const other = parseAmount(body); // euro, pounds, "400 dollars"... read as written, never converted
  if (other) return { value: other.raw, quote: other.raw };
  return strict;
}

function extractDeadline(body: string): { value: string; quote: string } | null {
  const line = labeled(body, ["deadline", "due"]);
  if (line) {
    const d = line.match(DATE_RE);
    return d ? { value: d[0], quote: d[0] } : { value: line, quote: line };
  }
  const re = new RegExp(`(?:\\b(?:by|before|until|no later than|closes?|due|deadline is|deadline:)\\s+)(${DATE_RE.source})`, "i");
  const m = body.match(re);
  if (m) return { value: m[1], quote: m[0] };
  const wd = body.match(/\b(?:by|before)\s+(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/i);
  if (wd) return { value: wd[1], quote: wd[0] };
  // numeric, foreign-language or vague dates (12/28, 15 de enero, Early February): take the one near a deadline word
  const found = findDateExpressions(body);
  const KEY = /\b(by|before|until|due|deadline|live|post|publish|upload|launch|deliver|antes|para el|locked|end of|timing|ideally)\b/i;
  for (const d of found) {
    const around = body.slice(Math.max(0, d.index - 50), d.index + d.text.length + 25);
    if (KEY.test(around)) return { value: d.text, quote: d.text };
  }
  const distinct = [...new Set(found.map((d) => d.text.toLowerCase()))];
  if (found.length && distinct.length === 1) return { value: found[0].text, quote: found[0].text };
  return null;
}

function extractUsage(body: string): string | null {
  const line = labeled(body, ["usage rights?", "usage", "rights"]);
  if (line) return line;
  const concrete = /(\d+\s*(?:days?|months?|years?)|perpetual|perpetuity|organic|whitelist|exclusiv|paid (?:usage|media))/i;
  for (const s of sentences(body)) if (concrete.test(s) && /usage|rights|organic|exclusiv|whitelist|use the content|perpetual/i.test(s)) return s.replace(/^(?:usage(?: rights)?|rights)\s*:\s*/i, "").replace(/[.!]+$/, "");
  return null;
}

const NOT_PERSON = /team|support|program|procurement|weekly|masterclass|media$|rocket|fast|labs|global|partnerships|studios|creators/i;
function extractContact(email: Email): string | null {
  const n = email.from.name.trim();
  if (/^[A-Z][a-z]+(?:\s[A-Z][a-z]+){1,2}$/.test(n) && !NOT_PERSON.test(n)) return n;
  const m = email.body.match(/(?:Best|Thanks|Cheers|Regards|Warmly|Kind regards|Xo)[,!]?\s*\n+\s*([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\s*$/m);
  return m ? m[1] : null;
}

function extractBrand(email: Email, brands: Brand[]): { value: string; quote: string } | null {
  const text = `${email.subject}\n${email.body}`;
  const onBehalf = email.body.match(/on behalf of ([A-ZÀ-Ý][^.,;\n]{1,40})/);
  if (onBehalf) return { value: onBehalf[1].trim(), quote: onBehalf[1].trim() };
  let best: { b: Brand; i: number } | null = null;
  for (const b of brands) {
    if (b.kind === "agency") continue;
    const i = text.toLowerCase().indexOf(b.name.toLowerCase());
    if (i >= 0 && (!best || i < best.i)) best = { b, i };
  }
  if (best) return { value: best.b.name, quote: text.slice(best.i, best.i + best.b.name.length) };
  const sender = registrable(domainOf(email.from.address));
  const byDomain = brands.find((b) => b.kind === "brand" && registrable(b.domain) === sender);
  if (byDomain) return { value: byDomain.name, quote: email.from.address };
  const m = email.body.match(/\bfrom ([A-Z][\w&'’.-]*(?: [A-Z&][\w&'’.-]*){0,3})/);
  return m ? { value: m[1], quote: m[1] } : null;
}

export function extractDealOffline(email: Email, brands: Brand[]): Deal {
  const deal = emptyDeal();
  const b = extractBrand(email, brands);
  if (b) deal.brand = b;
  const c = extractContact(email);
  if (c) deal.contact = { value: c, quote: c };
  const bu = extractBudget(email.body);
  if (bu) deal.budget = bu;
  const de = extractDeliverables(email.body);
  if (de) deal.deliverables = { value: de, quote: de };
  const dl = extractDeadline(email.body);
  if (dl) deal.deadline = dl;
  const u = extractUsage(email.body);
  if (u) deal.usageRights = { value: u, quote: u };
  return deal;
}

export function classifyOffline(email: Email, brands: Brand[], sig: SignalResult): ParsedClassification {
  const deal = extractDealOffline(email, brands);
  const signs = sig.signs.map((s) => ({ title: s.title, evidence: s.evidence }));
  const high = sig.signs.filter((s) => s.severity === "high");
  const medium = sig.signs.filter((s) => s.severity === "medium");

  if (high.length) {
    const top = high.slice(0, 2).map((s) => `${s.title.replace(/ \(ignored\)$/, "")}${s.evidence ? ` (“${wordClip(s.evidence, 60)}”)` : ""}`).join("; ");
    return { ok: true, label: "Scam", confidence: Math.min(98, 86 + 4 * high.length), reason: `${top}.`, signs, injections: [], deal: emptyDeal() };
  }

  const found = Object.values(deal).filter((f) => f.value).length;
  const askSigns = sig.signs.filter((s) => ASK_CODES.includes(s.code));
  const hasOffer = !!(deal.budget.value || deal.deliverables.value);
  const senderReg = registrable(domainOf(email.from.address));
  const verifiedBrand = brands.find((b) => registrable(b.domain) === senderReg);
  const verified = !!verifiedBrand;
  const freeMail = sig.signs.some((s) => s.code === "free-mail");

  if (sig.spam && !deal.brand.value) {
    return { ok: true, label: "Spam", confidence: 92, reason: "Mass-marketing message with no offer for this creator.", signs, injections: [], deal: emptyDeal() };
  }
  if (askSigns.length && hasOffer && !freeMail && !medium.some((s) => !ASK_CODES.includes(s.code))) {
    return { ok: true, label: "Needs checking", confidence: 70, reason: `Looks like a genuine offer, but it asks for bank or tax details (“${askSigns[0].evidence}”). Verify the company before sharing anything.`, signs, injections: [], deal };
  }
  if (hasOffer && deal.brand.value) {
    let conf = 52 + found * 6 + (verified ? 12 : 0) - (freeMail ? 8 : 0) - medium.length * 6;
    conf = Math.max(50, Math.min(96, conf));
    const facts = [
      verified ? `sent from ${verifiedBrand!.kind === "agency" ? "a known agency's" : "the brand's own"} domain (${senderReg})` : freeMail ? "sent from a free email address" : null,
      deal.budget.value ? "budget stated" : "no budget stated",
      deal.deliverables.value ? "deliverables stated" : null,
    ].filter(Boolean);
    return { ok: true, label: "Real deal", confidence: conf, reason: `${deal.brand.value}: ${facts.join(", ")}.`, signs, injections: [], deal };
  }
  const conf = 50 + (deal.brand.value ? 8 : 0) + (verified ? 6 : 0);
  return {
    ok: true,
    label: "Unclear",
    confidence: Math.min(conf, 68),
    reason: deal.brand.value ? "A brand reached out but there is no offer, budget or deliverables yet." : "Vague message with no brand, offer or details.",
    signs,
    injections: [],
    deal,
  };
}
