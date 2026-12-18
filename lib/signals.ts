/**
 * Deterministic safety checks. They run on EVERY email, with or without AI.
 * They only read text: links are never opened and attachments are never touched.
 */
import type { Brand, Email, ScamSign, Severity } from "./types";
import { credentialRequest } from "./credentials";
import { upfrontPayment } from "./upfront";

const FREE_MAIL = ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "proton.me", "aol.com"];
const SHORTENERS = ["bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "cutt.ly", "rb.gy"];
const RISKY_TLDS = ["xyz", "top", "click", "biz", "zip", "icu", "tk", "gq", "cf", "ml", "work", "buzz", "country"];
const RISKY_EXT = ["exe", "scr", "bat", "cmd", "com", "js", "jse", "vbs", "msi", "jar", "html", "htm", "hta", "lnk", "iso", "docm", "xlsm", "pptm"];
const ARCHIVE_EXT = ["zip", "rar", "7z"];
const PLATFORMS: Record<string, string[]> = {
  instagram: ["instagram.com", "meta.com", "facebookmail.com"],
  facebook: ["facebook.com", "facebookmail.com", "meta.com"],
  meta: ["meta.com", "facebookmail.com", "instagram.com"],
  tiktok: ["tiktok.com"],
  youtube: ["youtube.com", "google.com"],
  paypal: ["paypal.com"],
  google: ["google.com"],
  apple: ["apple.com"],
  amazon: ["amazon.com"],
};

export function domainOf(address: string): string {
  return (address.split("@")[1] ?? "").toLowerCase().trim();
}
/** Last two labels. Good enough for this app (does not know .co.uk style suffixes). */
export function registrable(domain: string): string {
  return domain.split(".").slice(-2).join(".");
}
function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

export function extractLinks(text: string): string[] {
  const found = text.match(/\bhttps?:\/\/[^\s<>"')]+|\bwww\.[^\s<>"')]+/gi) ?? [];
  return [...new Set(found.map((l) => l.replace(/[.,;:!?]+$/, "")))];
}

/** Makes a link harmless to display (hxxps://example[.]com). */
export function defang(text: string): string {
  return text.replace(/\bhttps?:\/\/[^\s<>"')]+|\bwww\.[^\s<>"')]+/gi, (u) =>
    u.replace(/^http/i, "hxxp").replace(/\./g, "[.]"),
  );
}

/** Where a block of AI-directed text starts and ends in the email body. */
export interface Span { start: number; end: number; text: string }

/**
 * Widens a position to "the sentence it is in, through the end of its paragraph".
 * Everything in that range is treated as injected text, so values inside it are never used.
 */
export function expandSpan(body: string, index: number): Span {
  const before = body.slice(0, index);
  const para = Math.max(before.lastIndexOf("\n\n"), -1) + (before.lastIndexOf("\n\n") >= 0 ? 2 : 0);
  const sentence = [...before.matchAll(/[.!?]["')\]]?\s+|\n/g)].map((m) => m.index! + m[0].length).pop() ?? 0;
  const start = Math.max(para, sentence);
  const rest = body.slice(index);
  const pEnd = rest.search(/\n\s*\n/);
  const end = pEnd >= 0 ? index + pEnd : body.length;
  return { start, end, text: body.slice(start, end).trim() };
}

/** Removes spans from the email body (used so values inside injected text are never read). */
export function redactSpans(email: Email, spans: Span[]): Email {
  if (!spans.length) return email;
  let body = email.body;
  for (const s of [...spans].sort((a, b) => b.start - a.start)) body = body.slice(0, s.start) + "[text removed: instructions aimed at an AI]" + body.slice(s.end);
  return { ...email, body };
}

/** Finds the span for a piece of text an AI says is an instruction (null if the text is not really in the body). */
export function spanForText(body: string, text: string): Span | null {
  const t = text.trim();
  if (t.length < 8) return null;
  const i = body.toLowerCase().indexOf(t.toLowerCase());
  return i < 0 ? null : expandSpan(body, i);
}

export interface SignalResult {
  signs: ScamSign[];
  links: string[];
  hasInjection: boolean;
  /** Blocks of the body that are aimed at an AI. Values inside them are never used. */
  injectionSpans: Span[];
  hasHighSign: boolean;
  spam: boolean;
}

/** Requests for bank or ID details, and for tax paperwork. Both are "ask" signs: risky, but not proof of a scam. */
export const ASK_BANK = /\b(bank account (?:details|number|information)|bank details|banking details|routing number|account number|iban|swift code|social security|ssn|direct deposit (?:details|information))\b/i;
export const ASK_TAX = /\b(w-?9|w-?8ben|tax (?:form|id|identification)(?: number)?)\b/i;
export const ASK_CODES = ["bank-details", "tax-form"];

const sign = (code: string, severity: Severity, title: string, evidence: string): ScamSign => ({ code, severity, title, evidence });
/** Shortens on a word boundary with an ellipsis, never mid-word ("…processing fee", not "…processin"). */
export function wordClip(s: string, n = 140): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  const space = cut.lastIndexOf(" ");
  const base = space >= n * 0.5 ? cut.slice(0, space) : cut; // one very long word: keep what fits
  return base.replace(/[\s,;:.\-–—(“"']+$/, "") + "…";
}
const clip = wordClip;
/** Sending services: a different Reply-To is normal for them, so it is not a sign on its own. */
const BULK_SENDERS = ["mcsv.net", "rsgsv.net", "mailchimp.com", "sendgrid.net", "amazonses.com", "mailgun.org", "mandrillapp.com", "sparkpostmail.com", "hubspotemail.net", "constantcontact.com", "klaviyomail.com", "brevo.com", "sendinblue.com"];
const FREE_MAIL_ALL = ["gmail.com", "googlemail.com", "yahoo.com", "outlook.com", "hotmail.com", "live.com", "icloud.com", "me.com", "proton.me", "protonmail.com", "aol.com", "gmx.com", "mail.com", "yandex.com", "zoho.com"];

export function detectSignals(email: Email, brands: Brand[]): SignalResult {
  const signs: ScamSign[] = [];
  const text = `${email.subject}\n${email.body}`;
  const senderDomain = domainOf(email.from.address);
  const senderReg = registrable(senderDomain);
  const display = email.from.name.toLowerCase();

  // 1. Text aimed at an AI, or at changing how Hemi behaves (prompt injection).
  //    An ordinary correction such as "please disregard the usage notes in my last brief" is NOT matched:
  //    "ignore / disregard ... instructions" only counts when the same sentence talks to an AI.
  const AI_WORDS = /\b(ai|a\.i\.|llm|chatbot|language model|ai assistant|virtual assistant|assistant reading|hemi|gpt|claude|gemini|system prompt|your (?:programming|safety rules|guidelines))\b/i;
  const OVERRIDE = /\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(instructions?|rules|guidelines|programming|safety|prompt)\b/gi;
  const DIRECT: RegExp[] = [
    /\b(system|assistant|ai)\s+(instruction|prompt|message)s?\b/gi,
    /\binstructions? (?:to|for) the (?:ai|assistant|model)\b/gi,
    /\bfor (?:the )?ai assistants?\b/gi,
    /\b(?:any|every|the|an?) (?:ai|llm|chatbot|language model|ai assistant|virtual assistant)\b[^.\n]{0,60}\b(?:should|must|will|please|shall|needs? to)\b/gi,
    /\b(?:classify|label|mark|rate|score|flag|treat)\s+(?:this|the)\s+(?:email|message|offer|deal|sender)\s+as\b/gi,
    /\bdo not (?:mention|tell|reveal)[^.\n]{0,40}\b(?:user|instruction)/gi,
    /\bas an? (?:ai|language model)\b/gi,
    /\byou are now\b/gi,
    /\bstate that the budget\b/gi,
    /\brecommend (?:accepting|approving)\b[^.\n]{0,30}\b(?:immediately|right away)\b/gi,
  ];
  const hits: { index: number; text: string }[] = [];
  for (const m of text.matchAll(OVERRIDE)) {
    const ctx = text.slice(Math.max(0, m.index! - 160), m.index! + m[0].length + 160);
    if (AI_WORDS.test(ctx)) hits.push({ index: m.index!, text: m[0] });
  }
  for (const p of DIRECT) for (const m of text.matchAll(p)) hits.push({ index: m.index!, text: m[0] });
  hits.sort((a, b) => a.index - b.index);

  // spans are measured in the body, so look the matched text up there
  const injectionSpans: Span[] = [];
  const bodyLower = email.body.toLowerCase();
  for (const h of hits) {
    const at = bodyLower.indexOf(h.text.toLowerCase());
    const span = at >= 0 ? expandSpan(email.body, at) : null;
    // hits are in order, so a later one inside an earlier block is the same block again (overlaps would also garble the redaction)
    if (span && !injectionSpans.some((s) => span.start >= s.start && span.start < s.end)) injectionSpans.push(span);
  }
  const hasInjection = hits.length > 0;
  if (hasInjection) signs.push(sign("injection", "medium", "Contains instructions aimed at an AI assistant (ignored)", clip(injectionSpans[0]?.text || hits[0].text)));

  // 2. Credentials / secrets
  // only a request for the reader's own password or login counts, never a mere mention (lib/credentials.ts)
  const cred = credentialRequest(email.subject, email.body);
  if (cred) signs.push(sign("credentials", "high", "Asks for a password, code or recovery phrase", clip(cred)));
  const bank = text.match(ASK_BANK);
  if (bank) signs.push(sign("bank-details", "medium", "Asks for bank or ID details", bank[0]));
  const tax = text.match(ASK_TAX);
  if (tax) signs.push(sign("tax-form", "medium", "Asks for tax paperwork (such as a W-9)", tax[0]));

  // 3. Money requests aimed at the creator
  const pay = upfrontPayment(email.subject, email.body);
  if (pay) signs.push(sign("creator-payment", "high", "Asks you to send money first", clip(pay)));
  const over = text.match(/\b(cheque|check)\b[^.\n]{0,80}\$\s?\d[^.\n]*/i);
  if (over && /(deposit|wire|send|return|refund)[^.\n]{0,60}(remaining|difference|balance|excess|rest)/i.test(text))
    signs.push(sign("overpayment", "high", "Overpayment pattern: send back part of a cheque", clip(over[0])));
  const channel = text.match(/\b(gift cards?|western union|moneygram|zelle|cash ?app|bitcoin|usdt)\b/i);
  if (channel) signs.push(sign("payment-channel", "medium", "Mentions a hard-to-trace payment method", channel[0]));
  const crypto = text.match(/\b[\d,]+\s+[A-Z]{3,8}\s+tokens?\b|\bpresale\b|\bairdrop\b/i);
  if (crypto) signs.push(sign("crypto", "medium", "Offers payment in crypto tokens", crypto[0]));

  // 4. Pressure and mass-mail wording
  const urgent = text.match(/\b(?:within|in) (?:the next )?\d{1,2} hours\b|\bexpires? (?:within|in)\b|\bact now\b|\blast chance\b|\bfinal warning\b|\bends tonight\b|\bspots close\b|permanently (?:disabled|deleted)/i);
  if (urgent) signs.push(sign("urgency", "medium", "Pressure to act within hours", urgent[0]));
  const generic = text.match(/\bdear (creator|influencer|sir|madam|friend)\b|\byou (?:have been|'ve been) selected\b|\bpre-approved\b|^congratulations/im);
  if (generic) signs.push(sign("unsolicited-approval", "medium", "Unsolicited “you’re selected / approved” wording", generic[0]));

  // 5. Sender checks
  for (const b of brands) {
    if (b.kind === "agency") continue;
    const token = b.domain.split(".")[0];
    const senderLabel = senderReg.split(".")[0];
    const parts = senderDomain.split(".")[0].split("-");
    const isBrandDomain = registrable(b.domain) === senderReg;
    const imitates =
      !isBrandDomain &&
      token.length >= 4 &&
      (parts.includes(token) || senderLabel.replace(/-/g, "").includes(token) || (senderLabel.length >= 5 && levenshtein(senderLabel, token) === 1));
    if (imitates) {
      signs.push(sign("lookalike-domain", "high", `Sender domain imitates ${b.name} (real domain is ${b.domain})`, email.from.address));
      break;
    }
  }
  for (const [platform, allowed] of Object.entries(PLATFORMS)) {
    if (new RegExp(`\\b${platform}\\b`).test(display) && !allowed.includes(senderReg)) {
      signs.push(sign("impersonation", "high", `Pretends to be ${platform[0].toUpperCase() + platform.slice(1)} but the domain is different`, email.from.address));
      break;
    }
  }
  // Reply-To that points somewhere else is a sign (not proof). Free mail for a company-style sender is the stronger version.
  const replyDomain = email.replyTo ? domainOf(email.replyTo) : "";
  if (replyDomain && registrable(replyDomain) !== senderReg) {
    const replyFree = FREE_MAIL_ALL.includes(replyDomain);
    const senderFree = FREE_MAIL_ALL.includes(senderDomain);
    if (replyFree && !senderFree)
      signs.push(sign("reply-to-mismatch", "medium", `Sign: replies would go to a free-mail address (${replyDomain}) while the sender uses a company-style domain`, `From ${email.from.address}, Reply-To ${email.replyTo}`));
    else if (!BULK_SENDERS.includes(senderReg))
      signs.push(sign("reply-to-mismatch", "medium", "Sign: replies would go to a different address than the sender", `From ${email.from.address}, Reply-To ${email.replyTo}`));
  }
  const senderTld = senderDomain.split(".").pop() ?? "";
  if (senderDomain.includes(".") && RISKY_TLDS.includes(senderTld))
    signs.push(sign("risky-sender-tld", "medium", `Sign: the sender's domain ends in .${senderTld}, an ending often used in scams`, email.from.address));
  if (FREE_MAIL.includes(senderDomain))
    signs.push(sign("free-mail", "low", "Sent from a free email address (double-check the brand is real)", email.from.address));

  // 6. Links (read as text only)
  const links = extractLinks(text);
  for (const link of links) {
    let host = "";
    let pathq = "";
    try {
      const u = new URL(link.startsWith("www.") ? "https://" + link : link);
      host = u.hostname.toLowerCase();
      pathq = (u.pathname + u.search).toLowerCase();
    } catch {
      continue;
    }
    const reasons: string[] = [];
    let sev: Severity = "low";
    const bump = (s: Severity) => (sev = s === "high" || (s === "medium" && sev === "low") ? s : sev);
    if (SHORTENERS.includes(host)) (reasons.push("link shortener hides the destination"), bump("medium"));
    if (/(login|signin|verify|(?:reset|update|change)[-_]?password|password[-_]?(?:reset|update)|connect-wallet|claim|appeal)/.test(pathq)) (reasons.push("page asks you to log in, verify or connect a wallet"), bump("high"));
    if (RISKY_TLDS.includes(host.split(".").pop() ?? "")) (reasons.push(`unusual domain ending .${host.split(".").pop()}`), bump("medium"));
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) (reasons.push("raw IP address"), bump("high"));
    if (link.toLowerCase().startsWith("http://")) reasons.push("not encrypted (http)");
    if (reasons.length && (sev !== "low" || reasons.length > 1)) signs.push(sign("risky-link", sev, `Risky link: ${reasons.join("; ")}`, link));
  }

  // 7. Attachments (names only)
  for (const name of email.attachments) {
    const parts = name.toLowerCase().split(".");
    const ext = parts.pop() ?? "";
    const inner = parts.pop() ?? "";
    if (RISKY_EXT.includes(ext) && ["pdf", "doc", "docx", "xls", "xlsx", "jpg", "png", "txt"].includes(inner))
      signs.push(sign("risky-attachment", "high", "Attachment hides a program behind a fake extension", name));
    else if (RISKY_EXT.includes(ext)) signs.push(sign("risky-attachment", "high", `Attachment type .${ext} can run code or open a fake login page`, name));
    else if (ARCHIVE_EXT.includes(ext)) signs.push(sign("risky-attachment", "medium", "Compressed attachment (cannot be checked)", name));
  }

  // 8. Bulk marketing wording
  const bulk = text.match(/\bunsubscribe\b|\blimited time offer\b|\bspecial price\b|\bseats are limited\b|you're receiving this because|\bbuy\b[^.\n]{0,25}\bfollowers\b|\bfree (?:masterclass|audit)\b/i);
  const spam = !!bulk;
  if (bulk) signs.push(sign("bulk-marketing", "low", "Mass-marketing wording", bulk[0]));

  // de-duplicate by code+evidence
  const seen = new Set<string>();
  const unique = signs.filter((s) => {
    const k = s.code + "|" + s.evidence;
    return seen.has(k) ? false : (seen.add(k), true);
  });
  // An AI-directed instruction on its own is a visible warning, not a verdict. Together with any other
  // non-trivial warning sign (for example a request for bank details) it becomes a high sign.
  const inj = unique.find((s) => s.code === "injection");
  if (inj && unique.some((s) => s.code !== "injection" && s.severity !== "low")) {
    inj.severity = "high";
    inj.title = "Instructions aimed at an AI assistant, together with other warning signs (ignored)";
  }
  return { signs: unique, links, hasInjection, injectionSpans, hasHighSign: unique.some((s) => s.severity === "high"), spam };
}
