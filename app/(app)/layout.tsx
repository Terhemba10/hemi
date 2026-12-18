import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import ModeBanner from "@/components/ModeBanner";
import { requireViewer, signInAvailable } from "@/lib/auth";
import { getRows } from "@/lib/data";
import { isOwner } from "@/lib/gmail";
import { getGmailStatus } from "@/lib/gmail-connect";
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
  const gm = await getGmailStatus(v);
  const gmail = gm.enabled
    ? {
        connected: gm.connected,
        needsReconnect: gm.needsReconnect,
        counts: {
          all: rows.filter((r) => r.email.source === "gmail").length,
          primary: rows.filter((r) => r.email.gmail?.category === "primary").length,
          promotions: rows.filter((r) => r.email.gmail?.category === "promotions").length,
          spam: rows.filter((r) => r.email.gmail?.category === "spam").length,
        },
      }
    : null;
  return (
    <AppShell gmail={gmail} counts={counts} account={{ kind: v.kind, email: isUser(v) ? v.email : undefined, owner: isOwner(v), canSignIn: signInAvailable() }}>
      <ModeBanner viewer={v} />
      {children}
    </AppShell>
  );
}
