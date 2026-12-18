import Link from "next/link";
import { CheckTag, Confidence, CreatorChip, Empty, PageHeader } from "@/components/ui";
import { requireViewer } from "@/lib/auth";
import { getNow, getRows } from "@/lib/data";
import { rankDeals } from "@/lib/priority";
import { formatMoney } from "@/lib/money";

export const metadata = { title: "Deals" };
export const dynamic = "force-dynamic";

const TIER = {
  Hot: "bg-red-500/15 text-red-800 ring-red-600/30 dark:text-red-300",
  Soon: "bg-accent/30 text-amber-900 ring-amber-500/40 dark:text-amber-200",
  Normal: "bg-sunken text-muted ring-line",
} as const;

export default async function DealsPage() {
  const now = getNow();
  const rows = await getRows(await requireViewer());
  const ranked = rankDeals(rows.filter((r) => r.analysis).map((r) => ({ email: r.email, analysis: r.analysis! })), now);
  const total = ranked.reduce((s, r) => s + (r.budget ?? 0), 0);
  const byId = new Map(rows.map((r) => [r.email.id, r.creator]));

  return (
    <>
      <PageHeader title="Deals" subtitle="Brand deals only, sorted by urgency (deadline and how long they have waited) and value (US-dollar budget; other currencies are shown as written, never converted). Emails that need checking, scams, spam and unclear emails are never ranked.">
        <div className="card px-4 py-2.5 text-sm"><span className="text-muted">Open fees stated (USD only): </span><span className="font-extrabold tabular-nums">{formatMoney(total)}</span></div>
      </PageHeader>

      {ranked.length === 0 ? (
        <Empty>No real deals yet.</Empty>
      ) : (
        <ol className="flex flex-col gap-3">
          {ranked.map((r, i) => {
            const d = r.analysis.deal;
            return (
              <li key={r.email.id}>
                <Link href={`/inbox/${r.email.id}`} className="card block p-4 transition-colors hover:border-brand sm:p-5">
                  <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                    <span role="img" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sunken text-sm font-extrabold tabular-nums" aria-label={`Rank ${i + 1}`}>{i + 1}</span>
                    <div className="min-w-0 flex-1 basis-60">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-extrabold">{d.brand.value ?? "Brand not stated"}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ring-1 ring-inset ${TIER[r.tier]}`}>{r.tier}</span>
                      </div>
                      <div className="truncate text-sm text-muted">{r.email.subject}</div>
                      <div className="mt-2"><CreatorChip creator={byId.get(r.email.id)!} /></div>
                    </div>
                    <dl className="grid min-w-0 flex-[2] basis-72 grid-cols-3 gap-3 text-sm">
                      <div><dt className="text-xs text-muted">Budget</dt><dd className={`font-bold ${d.budget.value ? "" : "italic text-muted"}`}>{r.budget ? formatMoney(r.budget) : (d.budget.value ?? "Not stated")}</dd>{r.checks.filter((c) => c.field === "budget").map((c) => <div key={c.message} className="mt-1"><CheckTag title={c.message} /></div>)}</div>
                      <div><dt className="text-xs text-muted">Deadline</dt><dd className={`font-bold ${d.deadline.value ? "" : "italic text-muted"}`}>{d.deadline.value ?? "Not stated"}</dd>{r.checks.filter((c) => c.field === "deadline").map((c) => <div key={c.message} className="mt-1"><CheckTag title={c.message} /></div>)}</div>
                      <div><dt className="text-xs text-muted">Waiting</dt><dd className="font-bold">{r.waited}</dd></div>
                    </dl>
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-2xl font-extrabold tabular-nums leading-none">{r.score}</span>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">priority</span>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                    {r.why.map((w) => <span key={w} className="rounded-md bg-sunken px-2 py-1 text-xs font-semibold text-muted">{w}</span>)}
                    <span className="ml-auto"><Confidence value={r.analysis.confidence} /></span>
                  </div>
                  {r.analysis.notes.filter((n) => n.includes("minimum rate")).map((n) => <p key={n} className="mt-2 text-sm font-semibold text-amber-800 dark:text-amber-200">⚠ {n}</p>)}
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
