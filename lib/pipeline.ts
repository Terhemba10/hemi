import { classifyOffline } from "./rules";
import { buildDraft } from "./draft";
import { detectSignals, type SignalResult } from "./signals";
import { emptyDeal, groundDeal, searchableText, type ParsedClassification } from "./parse";
import { parseMoney, formatMoney } from "./money";
import type { Analysis, AnalysisSource, Brand, Creator, Email, ScamSign, Settings } from "./types";

export const hasApiKey = () => !!process.env.ANTHROPIC_API_KEY?.trim();

/**
 * Pure step: takes a classification (from Claude or the offline rules) and applies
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
}): Analysis {
  const { email, creator, parsed, sig, source, now } = args;
  const notes = [...(args.notes ?? [])];
  let { label, confidence, reason } = parsed;

  if (sig.hasInjection) notes.push("This email contained instructions aimed at an AI. Hemi ignored them and treated them as a scam sign.");

  if (sig.hasHighSign && label !== "Scam") {
    notes.push(`Hemi's own safety checks overrode the AI label (“${label}”).`);
    label = "Scam";
    confidence = Math.max(confidence, 90);
    reason = sig.signs.filter((s) => s.severity === "high").slice(0, 2).map((s) => s.title.replace(/ \(ignored\)$/, "")).join("; ") + ".";
  }

  // Signs: Hemi's own checks plus any AI-reported sign whose evidence is really in the email.
  const signs: ScamSign[] = [...sig.signs];
  const hay = searchableText(email).toLowerCase();
  for (const s of parsed.signs) {
    const ev = s.evidence.trim();
    if (ev && hay.includes(ev.toLowerCase()) && !signs.some((x) => x.evidence.toLowerCase() === ev.toLowerCase()))
      signs.push({ code: "ai", severity: "medium", title: s.title, evidence: ev });
  }

  const isDeal = label === "Real deal" || label === "Unclear";
  const deal = isDeal ? groundDeal(parsed.deal, email) : emptyDeal();

  if (label === "Real deal") {
    const budget = parseMoney(deal.budget.value);
    if (budget !== null && budget < creator.minRate)
      notes.push(`Budget ${formatMoney(budget)} is below ${creator.name.split(" ")[0]}'s minimum rate (${formatMoney(creator.minRate)}).`);
  }

  return { emailId: email.id, label, confidence, reason, signs, deal, draft: null, source, analyzedAt: now.toISOString(), notes };
}

export function analyzeOffline(email: Email, creator: Creator, brands: Brand[], settings: Settings, now: Date, source: AnalysisSource = "demo-rules"): Analysis {
  const sig = detectSignals(email, brands);
  const parsed = classifyOffline(email, brands, sig);
  const a = finalizeAnalysis({ email, creator, parsed, sig, source, now });
  a.draft = buildDraft({ email, creator, deal: a.deal, label: a.label, settings });
  return a;
}

/** Live analysis with Claude. Falls back to the offline rules if the AI call or its answer fails. */
export async function analyzeLive(email: Email, creator: Creator, brands: Brand[], settings: Settings, now: Date): Promise<Analysis> {
  const { classifyWithClaude, draftWithClaude } = await import("./ai");
  const sig = detectSignals(email, brands);
  const notes: string[] = [];
  let parsed: ParsedClassification;
  let source: AnalysisSource = "claude";
  try {
    parsed = await classifyWithClaude(email, creator, sig.signs);
    if (!parsed.ok) throw new Error("unreadable answer");
  } catch (err) {
    notes.push(`The AI call failed (${err instanceof Error ? err.message : "error"}), so Hemi used its offline rules instead.`);
    parsed = classifyOffline(email, brands, sig);
    source = "demo-rules";
  }
  const a = finalizeAnalysis({ email, creator, parsed, sig, source, now, notes });
  if (a.label === "Real deal" || a.label === "Unclear") {
    try {
      a.draft = source === "claude" ? await draftWithClaude({ email, creator, deal: a.deal, settings }) : buildDraft({ email, creator, deal: a.deal, label: a.label, settings });
    } catch {
      a.draft = buildDraft({ email, creator, deal: a.deal, label: a.label, settings });
      a.notes.push("Draft written from a template because the AI call failed.");
    }
  }
  return a;
}
