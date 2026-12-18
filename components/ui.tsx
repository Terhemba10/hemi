import type { Creator, Label, Severity } from "@/lib/types";

const LABEL_STYLE: Record<Label, string> = {
  "Real deal": "bg-gradient-to-r from-emerald-400/25 to-teal-400/20 text-emerald-900 ring-teal-600/40 shadow-[0_0_calc(10px*var(--glow))_-2px_rgba(20,184,166,0.45)] dark:text-emerald-100",
  "Needs checking": "bg-gradient-to-r from-amber-400/30 to-amber-300/15 text-amber-950 ring-amber-500/55 shadow-[0_0_calc(10px*var(--glow))_-2px_rgba(245,158,11,0.45)] dark:text-amber-100",
  Spam: "bg-gradient-to-r from-slate-400/25 to-slate-300/15 text-slate-800 ring-slate-500/35 shadow-[0_0_calc(8px*var(--glow))_-3px_rgba(100,116,139,0.45)] dark:text-slate-100",
  Scam: "bg-gradient-to-r from-red-500/20 to-rose-400/20 text-red-900 ring-rose-600/40 shadow-[0_0_calc(10px*var(--glow))_-2px_rgba(244,63,94,0.45)] dark:text-red-100",
  Unclear: "bg-gradient-to-r from-indigo-400/20 to-slate-400/20 text-indigo-950 ring-indigo-500/35 shadow-[0_0_calc(9px*var(--glow))_-2px_rgba(99,102,241,0.4)] dark:text-indigo-100",
};
/** What the user reads. The stored label stays "Real deal". */
export const LABEL_DISPLAY: Record<Label, string> = { "Real deal": "Brand deal", "Needs checking": "Needs checking", Spam: "Spam", Scam: "Scam", Unclear: "Unclear" };

export function LabelBadge({ label, big }: { label: Label | null; big?: boolean }) {
  if (!label) return <span className="rounded-full bg-sunken px-2.5 py-1 text-xs font-bold text-muted ring-1 ring-line">Not analysed</span>;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-bold ring-1 ring-inset ${big ? "px-3.5 py-1.5 text-sm" : "px-2.5 py-1 text-xs"} ${LABEL_STYLE[label]}`}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {LABEL_DISPLAY[label]}
    </span>
  );
}

/** Small orange tag used wherever Hemi is not sure how to read something. */
export function CheckTag({ children, title }: { children?: React.ReactNode; title?: string }) {
  return <span title={title} className="inline-flex items-center rounded-md bg-orange-500/15 px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-orange-900 dark:text-orange-200">{children ?? "Needs checking"}</span>;
}

export function Confidence({ value }: { value: number }) {
  const color = value >= 85 ? "bg-emerald-500" : value >= 65 ? "bg-brand" : "bg-accent";
  return (
    <span className="inline-flex items-center gap-2 text-xs font-semibold text-muted" title={`Confidence ${value}%`}>
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-sunken" aria-hidden>
        <span className={`block h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
      </span>
      <span className="tabular-nums text-fg">{value}%</span>
      <span className="sr-only">confidence</span>
    </span>
  );
}

const SEV: Record<Severity, string> = {
  high: "bg-red-500/15 text-red-800 dark:text-red-300",
  medium: "bg-orange-400/20 text-orange-900 dark:text-orange-200",
  low: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
};
export function SeverityTag({ s }: { s: Severity }) {
  return <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide ${SEV[s]}`}>{s}</span>;
}

export function Avatar({ creator, size = 28 }: { creator: Creator; size?: number }) {
  const initials = creator.name.split(" ").map((p) => p[0]).join("");
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white" style={{ width: size, height: size, background: creator.color, fontSize: size * 0.4 }} aria-hidden>
      {initials}
    </span>
  );
}

export function CreatorChip({ creator }: { creator: Creator }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted">
      <Avatar creator={creator} size={20} />
      <span className="text-fg">{creator.name}</span>
    </span>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl"><span className="bg-gradient-to-r from-ink to-brand-dark bg-clip-text text-transparent dark:from-white dark:to-indigo-200">{title}</span></h1>
        {subtitle && <p className="mt-1 max-w-2xl text-[15px] text-muted">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: "good" | "bad" | "warn" }) {
  const dot = tone === "good" ? "bg-emerald-500" : tone === "bad" ? "bg-red-500" : tone === "warn" ? "bg-accent" : "bg-brand";
  const tint = tone === "good" ? "[--card-tint:linear-gradient(160deg,rgba(16,185,129,.11),transparent_65%)]" : tone === "bad" ? "[--card-tint:linear-gradient(160deg,rgba(244,63,94,.10),transparent_65%)]" : tone === "warn" ? "[--card-tint:linear-gradient(160deg,rgba(255,194,71,.16),transparent_65%)]" : "[--card-tint:linear-gradient(160deg,rgba(109,94,246,.11),transparent_65%)]";
  return (
    <div className={`card relative overflow-hidden p-4 ${tint}`}>
      <div aria-hidden className={`absolute inset-x-0 top-0 h-1 ${dot}`} />
      <div className="flex items-center gap-2 pt-1 text-xs font-semibold uppercase tracking-wide text-muted"><span className={`h-2 w-2 rounded-full ${dot}`} />{label}</div>
      <div className="mt-1 text-2xl font-extrabold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function EmptyIcon() {
  return (
    <span className="empty-icon" aria-hidden>
      <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12h5l2 3h4l2-3h5M5 5h14l2 7v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6z" /></svg>
    </span>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="card p-10 text-center text-muted">
      <div className="mb-3"><EmptyIcon /></div>
      {children}
    </div>
  );
}

const PROVIDER_NAMES: Record<string, string> = { gemini: "Gemini", groq: "Groq", claude: "Claude" };
/** Says which provider and model produced a result (or that no AI was involved). */
export function SourceTag({ a }: { a: { source: string; provider?: string; model?: string } }) {
  const live = a.source === "live";
  const text = live ? `${PROVIDER_NAMES[a.provider ?? ""] ?? a.provider} · ${a.model}` : a.source === "demo-saved" ? "Saved demo result · no AI" : "Offline rules · no AI";
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold ${live ? "bg-brand/10 text-brand-dark dark:bg-brand/25 dark:text-white" : "bg-sunken text-muted"}`} title="Which AI produced this result">
      <span aria-hidden>{live ? "✦" : "○"}</span>{text}
    </span>
  );
}
