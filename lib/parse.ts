/**
 * Turns an AI answer into safe, typed data. Pure functions, no network.
 * Rules: unknown labels become "Unclear"; missing values become null ("Not stated");
 * a value is only kept if the email really contains it.
 */
import { DEAL_FIELDS, LABELS, type Deal, type DealField, type Email, type Label } from "./types";

export interface ParsedClassification {
  ok: boolean;
  label: Label;
  confidence: number;
  reason: string;
  signs: { title: string; evidence: string }[];
  /** Text the AI says is an instruction aimed at an AI. Only kept if it really is in the email. */
  injections: string[];
  deal: Deal;
}

export const NOT_STATED = "Not stated";

export function emptyDeal(): Deal {
  return Object.fromEntries(DEAL_FIELDS.map((k) => [k, { value: null, quote: null }])) as Deal;
}

const MISSING = new Set(["", "n/a", "na", "none", "null", "undefined", "unknown", "not stated", "not specified", "not mentioned", "tbd", "tba", "-", "—", "unspecified", "not provided"]);

export function cleanValue(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (MISSING.has(s.toLowerCase().replace(/[.!]+$/, ""))) return null;
  return s;
}

export function normalizeLabel(raw: unknown): Label {
  const s = String(raw ?? "").toLowerCase().trim();
  if (!s) return "Unclear";
  if (/needs?[ _-]?(check|review|verif)|verify first|check first/.test(s)) return "Needs checking";
  const exact = LABELS.find((l) => l.toLowerCase() === s);
  if (exact) return exact;
  if (/scam|phish|fraud|malicious|fake/.test(s)) return "Scam";
  if (/spam|junk|promo|newsletter|marketing/.test(s)) return "Spam";
  if (/real|legit|genuine|deal|opportunity/.test(s) && !/not|unclear|maybe/.test(s)) return "Real deal";
  return "Unclear";
}

export function normalizeConfidence(raw: unknown): number {
  let n = typeof raw === "number" ? raw : parseFloat(String(raw ?? "").replace("%", ""));
  if (!Number.isFinite(n)) return 0;
  if (n > 0 && n <= 1) n *= 100; // 0.85 -> 85
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Finds the JSON object in an answer even when wrapped in ``` fences or extra words. */
export function extractJson(raw: string): unknown | null {
  const text = raw.replace(/```(?:json)?/gi, "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

function toField(raw: unknown): DealField {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>;
    const value = cleanValue(o.value);
    return { value, quote: value ? cleanValue(o.quote) : null };
  }
  const value = cleanValue(raw);
  return { value, quote: null };
}

export function parseClassification(raw: string): ParsedClassification {
  const json = extractJson(raw) as Record<string, any> | null;
  if (!json || typeof json !== "object") {
    return { ok: false, label: "Unclear", confidence: 0, reason: "Hemi could not read the AI answer, so this needs a human look.", signs: [], injections: [], deal: emptyDeal() };
  }
  const deal = emptyDeal();
  const src = (json.deal ?? {}) as Record<string, unknown>;
  for (const k of DEAL_FIELDS) {
    // accept camelCase and snake_case
    deal[k] = toField(src[k] ?? src[k.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase())]);
  }
  const rawSigns = Array.isArray(json.scam_signs ?? json.signs) ? ((json.scam_signs ?? json.signs) as unknown[]) : [];
  const signs = rawSigns
    .map((s) => (typeof s === "string" ? { title: s, evidence: "" } : { title: String((s as any)?.title ?? ""), evidence: String((s as any)?.evidence ?? "") }))
    .filter((s) => s.title.trim());
  const rawInj = json.ai_instructions ?? json.injected_instructions ?? json.instructions_to_ai;
  const injections = (Array.isArray(rawInj) ? rawInj : [])
    .map((x: unknown) => (typeof x === "string" ? x : String((x as any)?.text ?? (x as any)?.quote ?? "")))
    .map((x: string) => x.trim())
    .filter((x: string) => x.length >= 8)
    .slice(0, 5);
  return {
    ok: true,
    label: normalizeLabel(json.label),
    confidence: normalizeConfidence(json.confidence),
    reason: String(json.reason ?? "").trim().slice(0, 300) || "No reason given.",
    signs,
    injections,
    deal,
  };
}

const norm = (s: string) =>
  s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

export function searchableText(email: Email): string {
  return `${email.from.name} <${email.from.address}>\n${email.subject}\n${email.body}`;
}

/**
 * Anti-invention check. A field survives only if:
 *  - its quote appears in the email (or, with no quote, the value itself does), and
 *  - every number in the value also appears in the email.
 */
const TRAILING = new Set(["we", "our", "ours", "us", "i", "my", "is", "are", "was", "were", "has", "have", "had", "would", "will", "the", "a", "an", "and", "or", "but", "from", "at", "to", "for", "in", "of", "with", "by", "on", "this", "that", "your", "you", "it", "its", "here", "there", "hi", "hello"]);

/**
 * A brand name that is safe to store, show and put in a sentence: cut at the first sentence end or line break
 * ("Glow Skincare. We love your content" -> "Glow Skincare"), links removed, dangling words dropped
 * ("Glow Skincare We" -> "Glow Skincare"), and at most 40 characters. Null when nothing sensible is left.
 */
export function cleanBrand(v: string | null | undefined): string | null {
  if (!v) return null;
  let b = v.split(/[.!?;:]\s|[.!?;:]$|\r?\n/)[0].replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
  const words = b.split(" ");
  while (words.length > 1 && TRAILING.has(words[words.length - 1].toLowerCase().replace(/[^a-z]/g, ""))) words.pop();
  b = words.join(" ").replace(/[.,;:!?\s]+$/, "").trim();
  return b.length >= 2 && b.length <= 40 && !TRAILING.has(b.toLowerCase()) ? b : null;
}

export function groundDeal(deal: Deal, email: Email): Deal {
  const hay = norm(searchableText(email));
  const hayNoCommas = hay.replace(/(\d),(\d)/g, "$1$2");
  const out = emptyDeal();
  for (const k of DEAL_FIELDS) {
    const f = deal[k];
    if (!f.value) continue;
    const probe = norm(f.quote ?? f.value);
    if (!probe || !hay.includes(probe)) continue;
    const nums = f.value.replace(/(\d),(\d)/g, "$1$2").match(/\d+(?:\.\d+)?/g) ?? [];
    if (!nums.every((n) => hayNoCommas.includes(n))) continue;
    if (k === "brand") {
      const b = cleanBrand(f.value);
      if (b) out[k] = { value: b, quote: f.quote };
      continue;
    }
    out[k] = { value: f.value, quote: f.quote };
  }
  return out;
}

export function missingFields(deal: Deal): (typeof DEAL_FIELDS)[number][] {
  return DEAL_FIELDS.filter((k) => !deal[k].value);
}
