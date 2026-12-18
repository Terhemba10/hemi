import Link from "next/link";
import DraftEditor from "@/components/DraftEditor";
import { CreatorChip, Empty, LabelBadge, PageHeader } from "@/components/ui";
import { requireViewer } from "@/lib/auth";
import { getRows } from "@/lib/data";
import { getDrafts } from "@/lib/store";

export const metadata = { title: "Drafts" };
export const dynamic = "force-dynamic";

export default async function DraftsPage() {
  const viewer = await requireViewer();
  const saved = await getDrafts(viewer);
  const rows = (await getRows(viewer)).filter((r) => r.analysis?.draft);
  const approved = rows.filter((r) => saved[r.email.id]?.status === "approved").length;
  return (
    <>
      <PageHeader title="Drafts" subtitle="Short, friendly replies that ask only for the details that are missing. Edit them, then approve. Hemi never sends anything. There are no drafts for scams or spam.">
        <div className="card px-4 py-2.5 text-sm"><span className="font-extrabold tabular-nums">{approved}</span> <span className="text-muted">of {rows.length} approved</span></div>
      </PageHeader>
      {rows.length === 0 ? <Empty>No drafts yet.</Empty> : (
        <div className="flex flex-col gap-5">
          {rows.map(({ email, creator, analysis: a }) => (
            <section key={email.id} className="card p-5 sm:p-6">
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                <Link href={`/inbox/${email.id}`} className="font-extrabold hover:text-brand">Re: {email.subject}</Link>
                <LabelBadge label={a!.label} />
                <CreatorChip creator={creator} />
                {saved[email.id]?.status === "approved" && <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-300">Approved</span>}
              </div>
              <p className="mb-3 text-sm text-muted">To {email.from.name}{!email.from.address.endsWith(".invalid") && <> &lt;{email.from.address}&gt;</>}</p>
              <DraftEditor emailId={email.id} initialText={saved[email.id]?.text ?? a!.draft!} initialStatus={saved[email.id]?.status ?? "draft"} />
            </section>
          ))}
        </div>
      )}
    </>
  );
}
