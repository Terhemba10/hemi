/** One place that runs a live analysis for a user: consent, privacy filter, cache, daily limits, optional own key, saving. */
import { getBrands, nowFor } from "./data";
import { withPrivacyFilter } from "./ai";
import { analyzeLive, analyzeUnjudged, hasApiKey } from "./pipeline";
import { reserve } from "./limits";
import { isFreePlan } from "./plan";
import { withUserGeminiKey } from "./providers";
import { getAnalyses, getProfile, getSettings, saveAnalysis, selfCreator } from "./store";
import { getCreator } from "./data";
import type { Analysis, Creator, Email } from "./types";
import { isUser, type Viewer } from "./viewer";

export type AnalyzeResult =
  | { ok: true; analysis: Analysis; cached: boolean }
  | { ok: false; status: number; error: string; capped?: "user" | "ip" | "global"; consent?: boolean; offline?: Analysis };

export const CONSENT_TEXT =
  "Hemi is in free mode. Google may use text sent to the free Gemini API to improve its products. Do not paste private, financial or sensitive emails. Use the offline analyzer if you prefer.";

export const FRIENDLY_AI_ERROR = "Hemi's free AI is busy or out of allowance right now. Your saved results are still here. Please come back tomorrow.";

export async function creatorFor(v: Viewer, email: Email): Promise<Creator | null> {
  if (!email.pasted) return getCreator(email.creatorId) ?? null;
  const p = await getProfile(v);
  return p ? selfCreator(p) : null;
}

/** Does this user need to accept the free-mode notice before AI may see their text? */
export async function needsConsent(v: Viewer, ownKey: boolean): Promise<boolean> {
  if (!isFreePlan() || ownKey) return false;
  return !(await getProfile(v))?.consentAt;
}

/** persist: "shared" = sample emails (one cache for everyone), "owner" = this user only, "none" = nothing is stored. */
export async function analyzeEmail(a: { viewer: Viewer; email: Email; persist: "shared" | "owner" | "none"; ipKey: string; geminiKey: string | null; force?: boolean }): Promise<AnalyzeResult> {
  if (!isUser(a.viewer)) return { ok: false, status: 403, error: "The demo shows saved results only. Sign in to analyse emails." };
  const creator = await creatorFor(a.viewer, a.email);
  if (!creator) return { ok: false, status: 400, error: "Unknown creator." };

  if (a.persist !== "none" && !a.force) {
    const hit = (await getAnalyses(a.viewer))[a.email.id];
    if (hit?.source === "live") return { ok: true, analysis: hit, cached: true };
  }
  if (await needsConsent(a.viewer, !!a.geminiKey))
    return { ok: false, status: 403, consent: true, error: "Please read and accept the free-mode notice first. Until then only the offline analyzer is available." };
  if (!hasApiKey() && !a.geminiKey) return { ok: false, status: 503, error: "This deployment has no AI key, so only saved results and the offline checks are available." };

  const r = await reserve(a.viewer, a.ipKey, !!a.geminiKey);
  if (!r.ok) return { ok: false, status: 429, error: r.message, capped: r.scope };

  const settings = await getSettings(a.viewer);
  const analysis = await withPrivacyFilter(isFreePlan(), () => withUserGeminiKey(a.geminiKey, () => analyzeLive(a.email, creator, getBrands(), settings, nowFor(a.email))));
  if (analysis.source !== "live") {
    await r.release(); // nothing useful was produced, so it does not count against the user
    return { ok: false, status: 503, error: FRIENDLY_AI_ERROR };
  }
  if (a.persist !== "none") await saveAnalysis(a.viewer, analysis, a.persist === "shared");
  return { ok: true, analysis, cached: false };
}

/** The offline analyzer for a user's own email: Hemi's fixed safety checks only. No AI, nothing leaves the server. */
export function offlineAnalysis(email: Email, creator: Creator, note?: string): Analysis {
  return analyzeUnjudged(email, creator, getBrands(), nowFor(email), note);
}
