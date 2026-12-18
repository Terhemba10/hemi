import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import ModeBanner from "@/components/ModeBanner";
import { requireViewer, signInAvailable } from "@/lib/auth";
import { getRows } from "@/lib/data";
import { isOwner } from "@/lib/gmail";
import { getProfile } from "@/lib/store";
import { isUser } from "@/lib/viewer";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const v = await requireViewer();
  if (isUser(v) && !(await getProfile(v))?.onboarded) redirect("/onboarding");
  const rows = await getRows(v);
  const counts = {
    inbox: rows.length,
    deals: rows.filter((r) => r.analysis?.label === "Real deal").length,
    drafts: rows.filter((r) => r.analysis?.draft).length,
  };
  return (
    <AppShell counts={counts} account={{ kind: v.kind, email: isUser(v) ? v.email : undefined, owner: isOwner(v), canSignIn: signInAvailable() }}>
      <ModeBanner viewer={v} />
      {children}
    </AppShell>
  );
}
