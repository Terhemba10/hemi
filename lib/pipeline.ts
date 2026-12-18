import { classifyOffline, extractBudgetStrict, extractDealOffline } from "./rules";
import { buildDraft } from "./draft";
import { ASK_BANK, ASK_CODES, ASK_TAX, detectSignals, redactSpans, spanForText, wordClip, type SignalResult, type Span } from "./signals";
import { emptyDeal, groundDeal, searchableText, type ParsedClassification } from "./parse";
import { parseAmount, formatMoney } from "./money";
import { DEAL_LABELS, type Analysis, type AnalysisSource, type Brand, type Creator, type Deal, type Email, type ScamSign, type Settings } from "./types";

import { configuredProviders, redact } from "./providers";

/** True when at least one AI provider key is set. Demo mode applies only when this is false. */
export const hasApiKey = () => configuredProviders().length > 0;

const clip = (s: string, n: number) => wordClip(s, n);

/** Every block of the email that is aimed at an AI: Hemi's own finds plus the ones the AI reported (only if really in the email). */
export function collectSpans(email: Email, sig: SignalResult, parsed: ParsedClassification): { spans: Span[]; injections: { text: string; by: "hemi" | "ai" }[] } {
  const spans: Span[] = [...sig.injectionSpans];
  const injections: { text: string; by: "hemi" | "ai" }[] = sig.injectionSpans.map((s) => ({ text: clip(s.text, 300), by: "hemi" }));
  for (const t of parsed.injections ?? []) {
    const sp = spanForText(email.body, t);
    if (!sp) continue; // an AI claim that is not really in the email is ignored
    if (spans.some((x) => x.start <= sp.start && x.end >= sp.end)) continue; // Hemi already found it
    spans.push(sp);
    injections.push({ text: clip(sp.text, 300), by: "ai" });
  }
  return { spans, injections };
}

/**
 * Keeps values exact when the AI shortens them: the full brand name ("Kite Mobile", not "Kite"),
 * commission-only offers, and usage qualifiers such as "organic". Uses only text really in the email.
 */
export function repairDeal(deal: Deal, email: Email, brands: Brand[]): Deal {
  const off = groundDeal(extractDealOffline(email, brands), email);
  const out: Deal = { ...deal };
  // brand: "Kite" -> "Kite Mobile"
  const ob = off.brand.value, ab = deal.brand.value;
  if (ob && ab && ob.length > ab.length && ob.toLowerCase().startsWith(ab.toLowerCase().replace(/[.,]+$/, ""))) out.brand = off.brand;
  // budget: AI said nothing, but the email states a fee or a commission clearly
  if (!deal.budget.value) {
    const strict = extractBudgetStrict(email.body);
    if (strict) out.budget = groundDeal({ ...emptyDeal(), budget: strict }, email).budget;
  }
  // usage: keep qualifiers the AI dropped
  const ou = off.usageRights.value, au = deal.usageRights.value;
  if (ou) {
    const key = ou.match(/organic|exclusiv|perpetu|whitelist|paid (?:usage|media)/i)?.[0].toLowerCase().slice(0, 6);
    if (!au || (key && !au.toLowerCase().includes(key))) out.usageRights = off.usageRights;
  }
  return out;
}

/**
 * Pure step: takes a classification (from an AI or the offline rules) and applies
 * Hemi's own safety rules on top. The AI can never overrule these.
 */
export function finalizeAnalysis(args: {
  email: Email;
  creator: Creator;
  parsed: ParsedClassification;
  sig: SignalResult;
  source: AnalysisSource;
  now: Date;
  notes?: string[];
  brands?: Brand[];
}): Analysis {
  const { email, creator, parsed, sig, source, now } = args;
  const brands = args.brands ?? [];
  const notes = [...(args.notes ?? [])];
  let { label, confidence, reason } = parsed;

  // ---- Text aimed at an AI: a visible warning, and its values are never used.
  const { spans, injections } = collectSpans(email, sig, parsed);
  if (injections.length) notes.push("This email contains text aimed at an AI. Hemi ignored it and did not use any value from it.");

  // ---- Signs: Hemi's own checks plus AI-reported ones whose evidence is really in the email.
  const signs: ScamSign[] = sig.signs.map((s) => ({ ...s }));
  if (injections.some((i) => i.by === "ai") && !signs.some((s) => s.code === "injection"))
    signs.push({ code: "ai-injection", severity: "medium", title: "The AI found instructions aimed at an AI assistant (ignored)", evidence: clip(injections.find((i) => i.by === "ai")!.text, 140) });
  const hay = searchableText(email).toLowerCase();
  for (const s of parsed.signs) {
    const ev = s.evidence.trim();
    if (!ev || !hay.includes(ev.toLowerCase())) continue;
    if (signs.some((x) => x.evidence.toLowerCase() === ev.toLowerCase())) continue;
    if (spans.some((sp) => sp.text.toLowerCase().includes(ev.toLowerCase()))) continue; // that is the injected text itself
    if (ASK_BANK.test(ev) || ASK_TAX.test(ev) || ASK_BANK.test(s.title) || ASK_TAX.test(s.title)) continue; // already covered by Hemi's own ask sign
    signs.push({ code: "ai", severity: "medium", title: s.title, evidence: ev });
  }
  // An AI-directed instruction alone is only a warning. With any other warning sign it counts as high.
  const others = signs.some((s) => !s.code.includes("injection") && s.severity !== "low");
  for (const s of signs) if (s.code.includes("injection") && others && s.severity !== "high") {
    s.severity = "high";
    s.title = "Instructions aimed at an AI assistant, together with other warning signs (ignored)";
  }

  // ---- Deal values: read only from the email with injected text removed, kept exact.
  const clean = redactSpans(email, spans);
  let deal = groundDeal(parsed.deal, clean);
  if (source === "live") deal = repairDeal(deal, clean, brands);

  // ---- Clear scam signs always mean Scam, and the reason says which and why.
  const high = signs.filter((s) => s.severity === "high");
  if (high.length && label !== "Scam") {
    notes.push(`Hemi's own safety checks overrode the AI label (“${label}”).`);
    label = "Scam";
    confidence = Math.max(confidence, 90);
    reason = "Scam because: " + high.slice(0, 2).map((s) => `${s.title.replace(/ \(ignored\)$/, "")} (“${clip(s.evidence, 70)}”)`).join("; ") + ".";
  }

  // ---- Real-looking offer that asks for bank or tax details: "Needs checking", never "Scam" on that alone.
  const asks = signs.filter((s) => ASK_CODES.includes(s.code));
  const blockers = signs.filter((s) => s.severity !== "low" && !ASK_CODES.includes(s.code));
  if (asks.length && !blockers.length && label !== "Spam") {
    const off = groundDeal(extractDealOffline(clean, brands), clean);
    const offer = !!(deal.budget.value || deal.deliverables.value || off.budget.value || off.deliverables.value);
    const what = asks.some((s) => s.code === "tax-form") ? "tax paperwork" : "bank details";
    const fromScam = label === "Scam";
    const noFreeMail = !signs.some((s) => s.code === "free-mail");
    if (label === "Real deal" || (label === "Unclear" && offer) || (fromScam && offer && noFreeMail)) {
      if (fromScam) {
        notes.push("The AI called this a scam, but the only warning sign is the request for bank or tax details and nothing else looked wrong, so Hemi marked it Needs checking.");
        confidence = 70;
        if (!Object.values(deal).some((f) => f.value)) deal = off;
      } else confidence = Math.min(confidence, 85);
      label = "Needs checking";
      reason = `Looks like a genuine offer, but it asks for ${what} (“${clip(asks[0].evidence, 60)}”). Verify the company before sharing anything.`;
    }
  }

  if (!DEAL_LABELS.includes(label)) deal = emptyDeal();

  if (label === "Real deal" && creator.minRate > 0) { // your own emails have no minimum rate to compare with
    const amount = parseAmount(deal.budget.value);
    const first = creator.name.split(" ")[0];
    if (amount && amount.currency === "USD" && !amount.range && amount.amount < creator.minRate)
      notes.push(`Budget ${formatMoney(amount.amount)} is below ${first}'s minimum rate (${formatMoney(creator.minRate)}).`);
    else if (amount && amount.currency === "USD" && amount.range && amount.amount < creator.minRate)
      notes.push(`The lower end of the budget range (${formatMoney(amount.amount)}) is below ${first}'s minimum rate (${formatMoney(creator.minRate)}).`);
    else if (amount && amount.currency !== "USD")
      notes.push(`Budget “${amount.raw}” is not in dollars. Hemi does not convert currencies, so check it against ${first}'s minimum rate (${formatMoney(creator.minRate)}) yourself.`);
  }

  return { emailId: email.id, label, confidence, reason, signs, deal, draft: null, source, analyzedAt: now.toISOString(), injections, notes };
}

export function analyzeOffline(email: Email, creator: Creator, brands: Brand[], settings: Settings, now: Date, source: AnalysisSource = "demo-rules"): Analysis {
  const sig = detectSignals(email, brands);
  const parsed = classifyOffline(email, brands, sig);
  const a = finalizeAnalysis({ email, creator, parsed, sig, source, now, brands });
  a.draft = buildDraft({ email, creator, deal: a.deal, label: a.label, settings });
  return a;
}

/** Shown to visitors when the server has an AI key but the AI did not run (busy, allowance used up, or no consent). */
export const AI_UNAVAILABLE_TEXT = "Hemi's free AI is busy or used up today, so only the automatic safety checks ran. Full analysis works when the allowance resets.";
/** Local demo-mode build only: there is no AI key at all. */
export const DEMO_UNJUDGED_REASON = "Demo mode cannot judge new emails reliably. Add an AI key to get a real analysis. Only Hemi's automatic safety checks ran.";
export const UNJUDGED_REASON = AI_UNAVAILABLE_TEXT;
/** A saved email that no AI has read: the reason may be consent, a limit or a busy AI, so it claims none of them. */
export const NOT_ANALYSED = "Not analysed with AI yet. Only Hemi's automatic safety checks ran.";
/** Synced Gmail mail: the AI has simply not been asked yet (it only runs when the user clicks Analyse with AI). */
export const GMAIL_NOT_ANALYSED = "Not analysed with AI yet. Only Hemi's automatic safety checks ran. Click “Analyse with AI” to have it read in full.";

/**
 * A new (pasted) email with no working AI. Hemi's fixed safety checks still run and can still say Scam,
 * but nothing else is claimed: no deal details, no confidence, and no reply draft.
 */
export function analyzeUnjudged(email: Email, creator: Creator, brands: Brand[], now: Date, extraNote?: string, reasonOverride?: string): Analysis {
  const sig = detectSignals(email, brands);
  const parsed = classifyOffline(email, brands, sig);
  const a = finalizeAnalysis({ email, creator, parsed, sig, source: "demo-rules", now, brands });
  a.draft = null;
  a.unjudged = true;
  if (extraNote) a.notes.unshift(extraNote);
  if (a.label === "Scam") {
    a.notes.unshift("Safety checks found clear scam signs. Beyond those checks, offline rules cannot judge new emails reliably.");
    return a;
  }
  return { ...a, label: "Unclear", confidence: 0, reason: reasonOverride ?? (hasApiKey() ? AI_UNAVAILABLE_TEXT : DEMO_UNJUDGED_REASON), deal: emptyDeal() };
}

/** Live analysis with an AI provider. Falls back to the offline rules if every provider fails. */
export async function analyzeLive(email: Email, creator: Creator, brands: Brand[], settings: Settings, now: Date): Promise<Analysis> {
  const { classifyWithAI } = await import("./ai");
  const sig = detectSignals(email, brands);
  const notes: string[] = [];
  let parsed: ParsedClassification;
  let source: AnalysisSource = "live";
  let provider: string | undefined;
  let model: string | undefined;
  try {
    const r = await classifyWithAI(email, creator, sig.signs);
    parsed = r.parsed;
    provider = r.meta.provider;
    model = r.meta.model;
    const failed = r.meta.skipped.filter((x) => x.includes(" failed:"));
    if (failed.length) notes.push(`Fallback used: ${failed.join("; ")}`);
    if (!parsed.ok) throw new Error("unreadable answer");
  } catch (err) {
    const why = `The AI call failed (${redact(err instanceof Error ? err.message : "error").slice(0, 300)}), so Hemi used its offline rules instead.`;
    if (email.pasted) return analyzeUnjudged(email, creator, brands, now, why);
    notes.push(why);
    parsed = classifyOffline(email, brands, sig);
    source = "demo-rules";
    provider = model = undefined;
  }
  const a = finalizeAnalysis({ email, creator, parsed, sig, source, now, notes, brands });
  a.provider = provider;
  a.model = model;
  // Drafts are always built from a fixed first-person template (never written by an AI), so they can not promise anything or leak details.
  a.draft = buildDraft({ email, creator, deal: a.deal, label: a.label, settings });
  return a;
}
