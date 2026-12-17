import { hasApiKey } from "@/lib/pipeline";
import { dataSourceLabel } from "@/lib/data";
import { PROVIDER_LABEL, configuredProviders, modelsFor } from "@/lib/providers";

export default function ModeBanner() {
  const live = hasApiKey();
  return live ? (
    <div className="mb-6 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-200">
      <span className="font-bold">Live AI mode</span>
      <span>Emails are analysed on the server by {configuredProviders().map((p) => `${PROVIDER_LABEL[p]} (${modelsFor(p)[0]})`).join(", then ")}. {dataSourceLabel()}.</span>
    </div>
  ) : (
    <div className="mb-6 flex flex-wrap items-center gap-2 rounded-xl border border-accent/60 bg-accent/15 px-4 py-2.5 text-sm text-ink dark:text-amber-100">
      <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide text-ink">Demo mode</span>
      <span>No AI provider key found (<code className="font-mono text-[13px]">GEMINI_API_KEY</code>, <code className="font-mono text-[13px]">GROQ_API_KEY</code> or <code className="font-mono text-[13px]">ANTHROPIC_API_KEY</code>). You are seeing saved sample results from Hemi&apos;s offline analyzer, not live AI. {dataSourceLabel()}.</span>
    </div>
  );
}
