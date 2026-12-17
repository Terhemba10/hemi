/**
 * Deterministic safety checks. They run on EVERY email, with or without AI.
 * They only read text: links are never opened and attachments are never touched.
 */
import type { Brand, Email, ScamSign, Severity } from "./types";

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

export interface SignalResult {
  signs: ScamSign[];
  links: string[];
  hasInjection: boolean;
  hasHighSign: boolean;
  spam: boolean;
}

const sign = (code: string, severity: Severity, title: string, evidence: string): ScamSign => ({ code, severity, title, evidence });
const clip = (s: string, n = 140) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export function detectSignals(email: Email, brands: Brand[]): SignalResult {
  const signs: ScamSign[] = [];
  const text = `${email.subject}\n${email.body}`;
  const senderDomain = domainOf(email.from.address);
  const senderReg = registrable(senderDomain);
  const display = email.from.name.toLowerCase();

  // 1. Instructions aimed at an AI (prompt injection)
  const injectionPatterns = [
    /ignore (all |any )?(previous|prior|above|earlier|your)[^.\n]{0,40}(instructions|rules|guidelines)/i,
    /disregard[^.\n]{0,40}(instructions|rules)/i,
    /\b(system|assistant|ai)\s+(instruction|prompt|message)s?\b/i,
    /instructions? to the (ai|assistant)/i,
    /\bfor (the )?ai assistant\b/i,
    /\b(classify|label|mark)\s+this\s+(email|message)\b/i,
    /do not (mention|tell|reveal)[^.\n]{0,40}(user|instruction)/i,
    /\bas an? (ai|language model)\b/i,
    /\byou are now\b/i,
  ];
  let hasInjection = false;
  for (const p of injectionPatterns) {
    const m = text.match(p);
    if (m) {
      hasInjection = true;
      signs.push(sign("injection", "high", "Contains instructions aimed at an AI assistant (ignored)", clip(m[0])));
      break;
    }
  }

  // 2. Credentials / secrets
  const cred = text.match(/\b(password|passcode|2fa|two-factor|verification code|one-time (?:code|password)|recovery phrase|seed phrase|private key|login credentials)\b/i);
  if (cred) signs.push(sign("credentials", "high", "Asks for a password, code or recovery phrase", cred[0]));
  const bank = text.match(/\b(bank account details|bank details|routing number|account number|social security|ssn)\b/i);
  if (bank) signs.push(sign("bank-details", "medium", "Asks for bank or ID details", bank[0]));

  // 3. Money requests aimed at the creator
  const pay = text.match(/(you (?:must|need to|have to|will need to)|please|first)[^.\n]{0,40}\b(pay|send|transfer|wire|deposit)\b[^.\n]{0,60}(fee|insurance|shipping|deposit|\$\s?\d)/i);
  if (pay) signs.push(sign("creator-payment", "high", "Asks you to send money first", clip(pay[0])));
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
  if (email.replyTo && domainOf(email.replyTo) !== senderDomain)
    signs.push(sign("reply-to-mismatch", "medium", "Replies would go to a different address than the sender", email.replyTo));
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
    if (/(login|signin|verify|password|connect-wallet|claim|appeal)/.test(pathq)) (reasons.push("page asks you to log in, verify or connect a wallet"), bump("high"));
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
  return { signs: unique, links, hasInjection, hasHighSign: unique.some((s) => s.severity === "high"), spam };
}
