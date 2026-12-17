import { hasApiKey } from "@/lib/pipeline";
import { dataSourceLabel } from "@/lib/data";

export default function ModeBanner() {
  const live = hasApiKey();
  return live ? (
    <div className="mb-6 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-200">
      <span className="font-bold">Live AI mode</span>
      <span>Emails are analysed by Claude on the server. {dataSourceLabel()}.</span>
    </div>
  ) : (
    <div className="mb-6 flex flex-wrap items-center gap-2 rounded-xl border border-accent/60 bg-accent/15 px-4 py-2.5 text-sm text-ink dark:text-amber-100">
      <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide text-ink">Demo mode</span>
      <span>No <code className="font-mono text-[13px]">ANTHROPIC_API_KEY</code> found. You are seeing saved sample results from Hemi&apos;s offline analyzer, not live AI. {dataSourceLabel()}.</span>
    </div>
  );
}
