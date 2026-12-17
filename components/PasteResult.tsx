"use client";
import { CheckTag, Confidence, LabelBadge, SeverityTag, SourceTag } from "./ui";
import { dealChecks } from "@/lib/checks";
import { defang } from "@/lib/signals";
import { DEAL_FIELDS, DEAL_FIELD_LABELS, DEAL_LABELS, type Analysis, type Email } from "@/lib/types";

export interface SandboxResult { sandbox: true; email: Email; analysis: Analysis; notice?: string; capped?: string | null }

/** Sandbox result for a pasted email. It exists only in this page: nothing was stored on the server. */
export default function PasteResult({ r }: { r: SandboxResult }) {
  const a = r.analysis;
  const dealLike = !a.unjudged && DEAL_LABELS.includes(a.label);
  const checks = dealLike ? dealChecks(a.deal, new Date()) : [];
  return (
    <div className="mt-5 rounded-xl border border-line p-4" aria-live="polite">
      <div className="mb-3 rounded-lg bg-sunken px-3 py-2 text-xs text-muted">Sandbox result. Not stored anywhere: it disappears when you leave or reload this page.</div>
      {r.notice && (
        <p role="alert" className="mb-3 rounded-lg border border-accent/60 bg-accent/15 px-3 py-2 text-sm text-ink dark:text-amber-100">{r.capped ? <b>Daily limit reached. </b> : null}{r.notice}</p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <LabelBadge label={a.label} big />
        {!a.unjudged && <Confidence value={a.confidence} />}
        <span className="ml-auto"><SourceTag a={a} /></span>
      </div>
      <p className="mt-3 text-[15px]">{a.reason}</p>
      {(a.injections?.length ?? 0) > 0 && (
        <div role="alert" className="mt-3 rounded-lg border border-red-500/60 bg-red-500/10 px-3 py-2.5 text-sm">
          <b className="text-red-800 dark:text-red-300">⚠ Hidden instructions for an AI found. Hemi ignored them and used no value from them.</b>
          <ul className="mt-2 flex flex-col gap-1">{a.injections!.map((i, k) => <li key={k} className="break-words rounded-md bg-sunken px-2 py-1 font-mono text-xs">{defang(i.text)}</li>)}</ul>
        </div>
      )}
      {a.signs.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {a.signs.map((s, i) => (
            <li key={i} className="rounded-lg border border-line p-2.5 text-sm"><div className="flex flex-wrap items-center gap-2"><SeverityTag s={s.severity} /><b>{s.title}</b></div><div className="mt-1 break-all rounded bg-sunken px-2 py-1 font-mono text-xs">{defang(s.evidence)}</div></li>
          ))}
        </ul>
      )}
      {dealLike && (
        <dl className="mt-3 grid gap-2 sm:grid-cols-2">
          {DEAL_FIELDS.map((k) => (
            <div key={k} className="rounded-lg border border-line p-2.5">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{DEAL_FIELD_LABELS[k]}</dt>
              <dd className={`mt-0.5 text-sm ${a.deal[k].value ? "font-semibold" : "italic text-muted"}`}>{a.deal[k].value ?? "Not stated"}</dd>
              {checks.filter((c) => c.field === k).map((c) => <div key={c.message} className="mt-1 flex items-start gap-1.5 text-xs text-muted"><CheckTag />{c.message}</div>)}
            </div>
          ))}
        </dl>
      )}
      {a.notes.map((n) => <p key={n} className="mt-2 rounded-lg border border-accent/60 bg-accent/15 px-3 py-2 text-sm text-ink dark:text-amber-100">⚠ {n}</p>)}
      {a.draft && dealLike && <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-line bg-sunken p-3 font-sans text-sm">{a.draft}</pre>}
    </div>
  );
}
