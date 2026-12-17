import AppShell from "@/components/AppShell";
import ModeBanner from "@/components/ModeBanner";
import { requireViewer, signInAvailable } from "@/lib/auth";
import { getRows } from "@/lib/data";
import { isOwner } from "@/lib/gmail";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const v = await requireViewer();
  const rows = await getRows(v);
  const counts = {
    inbox: rows.length,
    deals: rows.filter((r) => r.analysis?.label === "Real deal").length,
    drafts: rows.filter((r) => r.analysis?.draft).length,
  };
  return (
    <AppShell counts={counts} account={{ kind: v.kind, email: v.email, owner: isOwner(v), canSignIn: signInAvailable() }}>
      <ModeBanner viewer={v} />
      {children}
    </AppShell>
  );
}
