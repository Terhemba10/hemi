import Link from "next/link";
import { Confidence, CreatorChip, Empty, LabelBadge, PageHeader, SourceTag, Stat } from "@/components/ui";
import PasteBox from "@/components/PasteBox";
import RunButton from "@/components/RunButton";
import OwnKeyField from "@/components/OwnKeyField";
import { requireViewer } from "@/lib/auth";
import { getCreators, getNow, getRows } from "@/lib/data";
import { formatWaited } from "@/lib/dates";
import { hasApiKey } from "@/lib/pipeline";
import { LABELS } from "@/lib/types";

export const metadata = { title: "Inbox" };
export const dynamic = "force-dynamic";

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ label?: string; creator?: string }> }) {
  const { label, creator } = await searchParams;
  const now = getNow();
  const viewer = await requireViewer();
  const all = await getRows(viewer);
  const rows = all
    .filter((r) => (!label || r.analysis?.label === label) && (!creator || r.creator.id === creator))
    .sort((a, b) => b.email.receivedAt.localeCompare(a.email.receivedAt));
  const count = (l: string) => all.filter((r) => r.analysis?.label === l).length;
  const todo = all.filter((r) => r.analysis?.source !== "live" && !r.analysis?.unjudged).map((r) => r.email.id);
  const pending = todo.length;
  const href = (p: { label?: string; creator?: string }) => {
    const q = new URLSearchParams();
    const l = "label" in p ? p.label : label;
    const c = "creator" in p ? p.creator : creator;
    if (l) q.set("label", l);
    if (c) q.set("creator", c);
    return `/inbox${q.size ? "?" + q : ""}`;
  };
  const chip = (active: boolean) => `rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-inset transition-colors ${active ? "bg-brand text-white ring-brand" : "bg-surface text-muted ring-line hover:text-fg"}`;

  return (
    <>
      <PageHeader title="Inbox" subtitle="Every brand email, labelled with a confidence score and a short reason. Hemi treats each email as untrusted and never opens its links or attachments.">
        {pending > 0 && <RunButton emailIds={todo} label={`Analyse ${pending} email${pending === 1 ? "" : "s"} with AI`} />}
      </PageHeader>

      <PasteBox creators={getCreators().map((c) => ({ id: c.id, name: c.name }))} live={hasApiKey()} sandbox={viewer.kind === "sandbox"} />
      <OwnKeyField />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Real deals" value={count("Real deal")} tone="good" hint="Ready to prioritise" />
        <Stat label="Need a look" value={count("Unclear") + count("Needs checking")} tone="warn" hint={`${count("Needs checking")} to verify, ${count("Unclear")} unclear`} />
        <Stat label="Scams caught" value={count("Scam")} tone="bad" hint="No replies drafted" />
        <Stat label="Spam" value={count("Spam")} hint="Ignored" />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2" aria-label="Filters">
        <Link href={href({ label: undefined })} className={chip(!label)}>All</Link>
        {LABELS.map((l) => <Link key={l} href={href({ label: l })} className={chip(label === l)}>{l} <span className="opacity-70">{count(l)}</span></Link>)}
        <span className="mx-1 hidden h-5 w-px bg-line sm:block" />
        <Link href={href({ creator: undefined })} className={chip(!creator)}>All creators</Link>
        {getCreators().map((c) => <Link key={c.id} href={href({ creator: c.id })} className={chip(creator === c.id)}>{c.name.split(" ")[0]}</Link>)}
      </div>

      {rows.length === 0 ? (
        <Empty>No emails match these filters.</Empty>
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {rows.map(({ email, creator: c, analysis: a }) => (
            <li key={email.id}>
              <Link href={`/inbox/${email.id}`} className="grid gap-2 px-4 py-4 transition-colors hover:bg-sunken sm:grid-cols-[1fr_auto] sm:gap-6 sm:px-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate font-bold">{email.from.name}</span>
                    <span className="truncate text-xs text-muted">{email.from.address}</span>
                  </div>
                  <div className="truncate text-[15px] font-semibold">{email.subject}</div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{a ? a.reason : "Not analysed yet. Run Hemi to label this email."}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1"><CreatorChip creator={c} />{a && (a.injections?.length ?? 0) > 0 && <span className="text-xs font-semibold text-red-700 dark:text-red-300">hidden AI instructions</span>}{a && a.signs.some((s) => s.severity !== "low") && <span className="text-xs font-semibold text-red-700 dark:text-red-300">{a.signs.filter((s) => s.severity !== "low").length} warning sign{a.signs.filter((s) => s.severity !== "low").length === 1 ? "" : "s"}</span>}</div>
                </div>
                <div className="flex items-center gap-3 sm:flex-col sm:items-end sm:gap-2">
                  <LabelBadge label={a?.label ?? null} />
                  {a && !a.unjudged && <Confidence value={a.confidence} />}
                  {a && <SourceTag a={a} />}
                  <span className="text-xs text-muted sm:order-last">waiting {formatWaited(email.receivedAt, now)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
