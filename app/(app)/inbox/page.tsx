import Link from "next/link";
import { Confidence, CreatorChip, Empty, LABEL_DISPLAY, LabelBadge, PageHeader, SourceTag, Stat } from "@/components/ui";
import PasteBox from "@/components/PasteBox";
import RunButton from "@/components/RunButton";
import OwnKeyField from "@/components/OwnKeyField";
import RowMenu from "@/components/RowMenu";
import SamplesButton from "@/components/SamplesButton";
import GmailSync from "@/components/GmailSync";
import ConsentCard from "@/components/ConsentCard";
import { CONSENT_TEXT } from "@/lib/analysis-service";
import { requireViewer } from "@/lib/auth";
import { getNow, getRows } from "@/lib/data";
import { isFreePlan } from "@/lib/plan";
import { getGmailStatus } from "@/lib/gmail-connect";
import { getProfile } from "@/lib/store";
import { formatWaited } from "@/lib/dates";
import { LABELS } from "@/lib/types";

export const metadata = { title: "Inbox" };
export const dynamic = "force-dynamic";

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ label?: string; src?: string; g?: string }> }) {
  const { label, src, g } = await searchParams;
  const now = getNow();
  const viewer = await requireViewer();
  const all = await getRows(viewer);
  const rows = all
    .filter((r) => (!label || r.analysis?.label === label) && (!src || (src === "mine" ? !r.email.sample : !!r.email.sample)) && (!g || (r.email.source === "gmail" && (g === "all" || r.email.gmail?.category === g))))
    .sort((a, b) => b.email.receivedAt.localeCompare(a.email.receivedAt));
  const count = (l: string) => all.filter((r) => r.analysis?.label === l).length;
  const isUser = viewer.kind === "user";
  const profile = await getProfile(viewer);
  const consented = !isFreePlan() || !!profile?.consentAt;
  const mine = all.filter((r) => !r.email.sample);
  const samples = all.filter((r) => r.email.sample);
  const empty = isUser && all.length === 0;
  // Synced Gmail mail is never in the bulk list: the AI only reads a Gmail message when the user clicks Analyse on that message.
  const todo = isUser && consented ? all.filter((r) => r.analysis?.source !== "live" && r.email.source !== "gmail").map((r) => r.email.id) : [];
  const gm = await getGmailStatus(viewer);
  const pending = todo.length;
  const href = (p: { label?: string; src?: string }) => {
    const gg = g;
    const q = new URLSearchParams();
    const l = "label" in p ? p.label : label;
    const c = "src" in p ? p.src : src;
    if (l) q.set("label", l);
    if (c) q.set("src", c);
    if (gg) q.set("g", gg);
    return `/inbox${q.size ? "?" + q : ""}`;
  };
  const chip = (active: boolean) => `rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-inset transition-colors ${active ? "bg-brand text-white ring-brand" : "bg-surface text-muted ring-line hover:text-fg"}`;

  return (
    <>
      <PageHeader title="Inbox" subtitle="Every email, labelled with a confidence score and a short reason. Hemi treats each email as untrusted, never opens its links or attachments, and never sends anything.">
        {pending > 0 && <RunButton emailIds={todo} label={`Analyse ${pending} email${pending === 1 ? "" : "s"} with AI`} />}
      </PageHeader>

      {isUser && isFreePlan() && !consented && <ConsentCard text={CONSENT_TEXT} />}
      {empty && (
        <div className="mb-6 rounded-2xl border border-line bg-gradient-to-br from-brand/10 via-transparent to-accent/10 p-8 text-center">
          <div className="text-3xl" aria-hidden>📬</div>
          <h2 className="mt-2 text-xl font-extrabold">No emails yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">Paste an email or upload one as a text or .eml file, and Hemi will label it, show its evidence and draft a reply for you to copy. Only you can see what you add.</p>
          <p className="mt-4 text-xs text-muted">Just want a look first? <SamplesButton loaded={false} small /></p>
        </div>
      )}
      {isUser && gm.connected && <GmailSync lastSyncedAt={gm.lastSyncedAt} needsReconnect={gm.needsReconnect} />}
      {isUser && gm.enabled && !gm.connected && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm">
          <span className="rounded-md bg-brand/10 px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide text-brand-dark dark:bg-brand/25 dark:text-white">Gmail beta</span>
          <span className="min-w-0 flex-1 text-muted">{gm.full ? "Gmail beta is full: paste or upload your emails instead." : "Optional: bring your Gmail in, read-only."}</span>
          {!gm.full && <Link href="/gmail" className="btn btn-ghost !py-1">Connect Gmail</Link>}
        </div>
      )}
      {isUser && <PasteBox consented={consented} prominent={empty} />}
      {samples.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-accent/60 bg-accent/15 px-4 py-2.5 text-sm">
          <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide text-ink">Sample</span>
          <span className="min-w-0 flex-1">{samples.length} made-up sample emails are loaded so you can explore. They are not real mail.</span>
          <SamplesButton loaded small />
        </div>
      )}
      {isUser && <OwnKeyField />}

      {!empty && <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Brand deals" value={count("Real deal")} tone="good" hint="Ready to prioritise" />
        <Stat label="Need a look" value={count("Unclear") + count("Needs checking")} tone="warn" hint={`${count("Needs checking")} to verify, ${count("Unclear")} unclear`} />
        <Stat label="Scams caught" value={count("Scam")} tone="bad" hint="No replies drafted" />
        <Stat label="Spam" value={count("Spam")} hint="Ignored" />
      </div>}

      {!empty && <nav className="mb-4 flex flex-wrap items-center gap-2" aria-label="Filters">
        <Link href={href({ label: undefined })} className={chip(!label)}>All</Link>
        {LABELS.map((l) => <Link key={l} href={href({ label: l })} className={chip(label === l)}>{LABEL_DISPLAY[l]} <span className="opacity-70">{count(l)}</span></Link>)}
        {isUser && (
          samples.length > 0 && (
              <>
                <span className="mx-1 hidden h-5 w-px bg-line sm:block" />
                <Link href={href({ src: undefined })} className={chip(!src)}>Everything</Link>
                <Link href={href({ src: "mine" })} className={chip(src === "mine")}>My emails <span className="opacity-70">{mine.length}</span></Link>
                <Link href={href({ src: "samples" })} className={chip(src === "samples")}>Samples <span className="opacity-70">{samples.length}</span></Link>
              </>
            )
        )}
      </nav>}

      {empty ? null : rows.length === 0 ? (
        <Empty>No emails match these filters.</Empty>
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {rows.map(({ email, creator: c, analysis: a }) => (
            <li key={email.id} className="relative">
              {isUser && <RowMenu emailId={email.id} subject={email.subject} />}
              <Link href={`/inbox/${email.id}`} className={`grid gap-2 px-4 py-4 transition-colors hover:bg-sunken sm:grid-cols-[1fr_auto] sm:gap-6 sm:px-5 ${isUser ? "pr-12 sm:pr-14" : ""}`}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate font-bold">{email.from.name}</span>
                    <span className="truncate text-xs text-muted">{email.from.address}</span>
                  </div>
                  <div className="truncate text-[15px] font-semibold">{email.subject}</div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{a ? a.reason : "Not analysed yet."}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">{email.sample ? <span className="rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-ink">Sample</span> : email.source === "gmail" ? <span className="rounded-md bg-brand/10 px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-brand-dark dark:bg-brand/25 dark:text-white">From Gmail{email.gmail && email.gmail.category !== "primary" ? ` · ${email.gmail.category}` : ""}</span> : email.pasted ? <span className="text-xs font-semibold text-brand-dark dark:text-white">{email.source === "upload" ? "Uploaded" : email.source === "paste" ? "Pasted" : "My email"}</span> : <CreatorChip creator={c} />}{a && (a.injections?.length ?? 0) > 0 && <span className="text-xs font-semibold text-red-700 dark:text-red-300">hidden AI instructions</span>}{a?.signs.some((s) => s.severity !== "low") && <span className="text-xs font-semibold text-red-700 dark:text-red-300">{a.signs.filter((s) => s.severity !== "low").length} warning sign{a.signs.filter((s) => s.severity !== "low").length === 1 ? "" : "s"}</span>}</div>
                </div>
                <div className="flex items-center gap-3 sm:flex-col sm:items-end sm:gap-2">
                  <LabelBadge label={a?.unjudged && email.source === "gmail" && a.label === "Unclear" ? null : (a?.label ?? null)} />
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
