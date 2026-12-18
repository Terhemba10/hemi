import Link from "next/link";
import { redirect } from "next/navigation";
import { Avatar, LabelBadge, PageHeader } from "@/components/ui";
import { requireViewer } from "@/lib/auth";
import { getCreators, getRows } from "@/lib/data";
import { formatMoney, parseMoney } from "@/lib/money";

export const metadata = { title: "Creators" };
export const dynamic = "force-dynamic";

const fmt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : Math.round(n / 1e3) + "K");

export default async function CreatorsPage() {
  const viewer = await requireViewer();
  if (viewer.kind === "user") redirect("/inbox"); // creators are part of the demo; signed-in users are their own "creator"
  const rows = await getRows(viewer);
  return (
    <>
      <PageHeader title="Creators" subtitle="The creators you manage, and which emails are addressed to each of them." />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {getCreators().map((c) => {
          const mine = rows.filter((r) => r.creator.id === c.id);
          const deals = mine.filter((r) => r.analysis?.label === "Real deal");
          const value = deals.reduce((s, r) => s + (parseMoney(r.analysis!.deal.budget.value) ?? 0), 0);
          return (
            <section key={c.id} className="card min-w-0 p-5 sm:p-6">
              <div className="flex items-start gap-4">
                <Avatar creator={c} size={52} />
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-extrabold">{c.name}</h2>
                  <div className="text-sm text-muted">{c.handle} · {c.niche}</div>
                </div>
                <div className="text-right"><div className="text-xl font-extrabold tabular-nums">{fmt(c.followers)}</div><div className="text-xs text-muted">followers</div></div>
              </div>
              <p className="mt-3 text-[15px] text-muted">{c.bio}</p>
              <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <div className="rounded-xl bg-sunken p-3"><dt className="text-xs text-muted">Min. rate</dt><dd className="font-extrabold">{formatMoney(c.minRate)}</dd></div>
                <div className="rounded-xl bg-sunken p-3"><dt className="text-xs text-muted">Brand deals</dt><dd className="font-extrabold">{deals.length}</dd></div>
                <div className="rounded-xl bg-sunken p-3"><dt className="text-xs text-muted">Offers stated</dt><dd className="font-extrabold">{formatMoney(value)}</dd></div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-1.5">{c.platforms.map((p) => <span key={p} className="rounded-md border border-line px-2 py-0.5 text-xs font-semibold text-muted">{p}</span>)}</div>
              <h3 className="mb-2 mt-5 text-sm font-bold">Emails for {c.name.split(" ")[0]} ({mine.length})</h3>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {mine.map(({ email, analysis: a }) => (
                  <li key={email.id}>
                    <Link href={`/inbox/${email.id}`} className="flex items-center gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-sunken">
                      <span className="min-w-0 flex-1 truncate font-semibold">{email.subject}</span>
                      <LabelBadge label={a?.label ?? null} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
