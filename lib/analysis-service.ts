/** One place that runs a live analysis for a viewer: cache check, daily limits, optional own key, saving. */
import { getBrands, getCreator, getNow } from "./data";
import { analyzeLive, hasApiKey } from "./pipeline";
import { reserve } from "./limits";
import { withUserGeminiKey } from "./providers";
import { getAnalyses, getSettings, saveAnalysis } from "./store";
import type { Analysis, Email } from "./types";
import type { Viewer } from "./viewer";

export type AnalyzeResult =
  | { ok: true; analysis: Analysis; cached: boolean }
  | { ok: false; status: number; error: string; capped?: "visitor" | "ip" | "global" };

/** persist: "shared" = sample emails (one cache for everyone), "owner" = this user only, "none" = nothing is stored (sandbox paste). */
export async function analyzeEmail(a: { viewer: Viewer; email: Email; persist: "shared" | "owner" | "none"; ipKey: string; geminiKey: string | null; force?: boolean }): Promise<AnalyzeResult> {
  const creator = getCreator(a.email.creatorId);
  if (!creator) return { ok: false, status: 400, error: "Unknown creator." };

  if (a.persist !== "none" && !a.force) {
    const hit = (await getAnalyses(a.viewer))[a.email.id];
    if (hit?.source === "live") return { ok: true, analysis: hit, cached: true };
  }
  if (!hasApiKey() && !a.geminiKey) return { ok: false, status: 503, error: "This deployment has no AI key, so only saved results are shown. You can paste your own Gemini key to analyse live." };

  const r = await reserve(a.viewer, a.ipKey, !!a.geminiKey);
  if (!r.ok) return { ok: false, status: 429, error: r.message, capped: r.scope };

  const settings = await getSettings(a.viewer);
  const analysis = await withUserGeminiKey(a.geminiKey, () => analyzeLive(a.email, creator, getBrands(), settings, getNow()));
  if (analysis.source !== "live") {
    await r.release(); // nothing useful was produced, so it does not count against the visitor
    const why = analysis.notes.find((n) => n.startsWith("The AI call failed")) ?? "The AI is unavailable right now.";
    return { ok: false, status: 502, error: why.slice(0, 300) };
  }
  if (a.persist !== "none") await saveAnalysis(a.viewer, analysis, a.persist === "shared");
  return { ok: true, analysis, cached: false };
}
