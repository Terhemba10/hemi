import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import GmailDisconnect from "@/components/GmailDisconnect";
import { PageHeader } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { BETA_FULL_TEXT, FIRST_IMPORT_MAX, IMPORT_DAYS, LATER_SYNC_MAX, RECONNECT_TEXT, getGmailStatus, gmailCap, gmailEnabled } from "@/lib/gmail-connect";
import { isUser } from "@/lib/viewer";

export const metadata = { title: "Connect Gmail (beta)" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  full: BETA_FULL_TEXT,
  mismatch: "That Google account is not the one you signed in to Hemi with, so nothing was connected. Choose the same account and try again.",
  denied: "Google did not give Hemi permission, so nothing was connected.",
  scope: "Google did not grant read-only Gmail access (the checkbox for it was left empty), so nothing was connected.",
  state: "The connection could not be verified (it may have timed out). Please start again.",
  failed: "Connecting to Google failed. Please try again in a minute.",
};

export default async function GmailPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!gmailEnabled()) notFound();
  const viewer = await getViewer();
  if (!isUser(viewer)) redirect("/signin");
  const st = await getGmailStatus(viewer);
  const { error } = await searchParams;
  const err = error ? (ERRORS[error] ?? ERRORS.failed) : null;

  return (
    <>
      <PageHeader title="Connect Gmail (beta)" subtitle="Optional. You can always paste or upload emails instead." />
      {err && <p role="alert" className="mb-4 rounded-lg border border-red-500/60 bg-red-500/10 px-3 py-2 text-sm font-semibold">{err}</p>}

      {st.full ? (
        <section className="card p-5 sm:p-6"><p className="text-[15px] font-semibold">{BETA_FULL_TEXT}.</p><p className="mt-2 text-sm text-muted">The beta is limited to {gmailCap()} people. Nothing else changes: <Link href="/inbox" className="font-semibold underline">go to your inbox</Link>.</p></section>
      ) : st.connected ? (
        <section className="card flex flex-col gap-4 p-5 sm:p-6">
          <p className="text-[15px]">Connected as <b className="break-all">{st.googleEmail}</b>. {st.lastSyncedAt ? `Last synced ${new Date(st.lastSyncedAt).toUTCString().slice(0, 22)} UTC.` : "Not synced yet: open your inbox."}</p>
          {st.needsReconnect && (
            <div className="rounded-lg border border-accent/60 bg-accent/15 px-3 py-2 text-sm">
              <p className="font-semibold">{RECONNECT_TEXT}</p>
              <form action="/api/gmail/start" method="post" className="mt-2"><button type="submit" className="btn btn-primary">Reconnect Gmail</button></form>
            </div>
          )}
          <p className="text-sm text-muted">Hemi reads up to {FIRST_IMPORT_MAX} emails from the last {IMPORT_DAYS} days the first time, then up to {LATER_SYNC_MAX} new ones each time you open the inbox or press Refresh.</p>
          <div className="flex flex-wrap gap-3"><Link href="/inbox" className="btn btn-primary">Open inbox</Link><GmailDisconnect /></div>
        </section>
      ) : (
        <section className="card p-5 sm:p-6" aria-label="Before you connect">
          <h2 className="text-lg font-extrabold">Before you connect, in plain English</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px]">
            <li><b>Hemi reads your mail, read-only.</b> It can look at your messages but cannot change anything.</li>
            <li><b>It never sends or deletes anything</b>, and never labels, moves or replies. Hemi only ever makes read requests to Gmail.</li>
            <li><b>It stores what it reads, encrypted.</b> Sender, subject, date, Gmail labels and the message text. For attachments it keeps only the file names, never the files.</li>
            <li><b>It never sends your mail to the AI on its own.</b> The AI only reads a message when you click “Analyse with AI” on it (after the free-mode notice, with personal details removed).</li>
            <li><b>You will see Google’s “unverified app” warning.</b> Hemi is in beta and Google has not reviewed it yet. You can click “Advanced”, then “Go to Hemi (unsafe)”, to continue. Only continue if you trust this Hemi.</li>
            <li><b>You can disconnect any time</b> from Settings or here. That takes the permission back at Google and deletes the emails Hemi brought in. Emails you pasted or uploaded stay.</li>
          </ul>
          <p className="mt-3 text-sm text-muted">Hemi asks for the Google permission “View your email messages and settings” (<code className="font-mono">gmail.readonly</code>) and nothing more. Beta limit: {gmailCap()} people.</p>
          <form action="/api/gmail/start" method="post" className="mt-5 flex flex-wrap gap-3">
            <button type="submit" className="btn btn-primary">Continue to Google</button>
            <Link href="/inbox" className="btn btn-ghost">No thanks</Link>
          </form>
        </section>
      )}
    </>
  );
}
