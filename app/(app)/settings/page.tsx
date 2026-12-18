import SettingsForm from "@/components/SettingsForm";
import ThemeToggle from "@/components/ThemeToggle";
import { PageHeader } from "@/components/ui";
import { modelsFor } from "@/lib/providers";
import { hasApiKey } from "@/lib/pipeline";
import OwnKeyField from "@/components/OwnKeyField";
import DangerZone from "@/components/DangerZone";
import { requireViewer } from "@/lib/auth";
import GmailDisconnect from "@/components/GmailDisconnect";
import Link from "next/link";
import { getGmailStatus } from "@/lib/gmail-connect";
import { geminiPlan } from "@/lib/plan";
import { getProfile, getSettings } from "@/lib/store";
import { isUser } from "@/lib/viewer";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const viewer = await requireViewer();
  const live = hasApiKey();
  const user = isUser(viewer);
  const profile = await getProfile(viewer);
  const plan = geminiPlan();
  const gm = await getGmailStatus(viewer);
  return (
    <>
      <PageHeader title="Settings" subtitle="Your details for reply drafts, plus how Hemi is running." />
      {user && <OwnKeyField />}
      <div className="grid gap-6 lg:grid-cols-2">
        {user ? <section className="card p-5 sm:p-6"><h2 className="mb-4 text-lg font-extrabold">Your details</h2><SettingsForm initial={await getSettings(viewer)} /></section> : <section className="card p-5 sm:p-6"><h2 className="mb-2 text-lg font-extrabold">Demo</h2><p className="text-sm text-muted">You are in the demo: nothing is stored and nothing can be changed. Sign in to set your details and use your own emails.</p></section>}
        <div className="flex flex-col gap-6">
          <section className="card p-5 sm:p-6">
            <h2 className="mb-3 text-lg font-extrabold">How AI is used</h2>
            <p className="text-[15px]">{live ? <><b className="text-emerald-700 dark:text-emerald-300">Live.</b> Gemini ({modelsFor("gemini").join(" then ")}) analyses emails you choose to analyse.</> : <><b>Offline.</b> No AI key is set, so only the offline safety checks run.</>}</p>
            <p className="mt-2 text-sm text-muted">{plan === "free" ? "Hemi runs on the free Gemini plan: Google may use text sent to it to improve its products, so obvious personal details are removed before sending." : "Hemi runs on the paid Gemini API, which Google does not use to improve its products."}</p>
            {profile && plan === "free" && <p className="mt-2 text-sm">{profile.consentAt ? <>You accepted the free-mode notice on {new Date(profile.consentAt).toUTCString().slice(0, 16)}.</> : <>You have not accepted the free-mode notice, so only offline checks run on your emails. You can accept it on the Inbox page.</>}</p>}
          </section>
          <section className="card p-5 sm:p-6">
            <h2 className="mb-3 text-lg font-extrabold">Appearance</h2>
            <p className="mb-3 text-sm text-muted">Light by default. Your choice is remembered on this device.</p>
            <ThemeToggle />
          </section>
          {user && gm.enabled && (
            <section className="card p-5 sm:p-6" aria-label="Gmail">
              <h2 className="mb-3 text-lg font-extrabold">Gmail (beta)</h2>
              {gm.connected ? (
                <div className="flex flex-col gap-3">
                  <p className="text-sm">Connected as <b className="break-all">{gm.googleEmail}</b>{gm.needsReconnect ? ". It needs to be reconnected." : "."} Read-only: Hemi never sends or deletes anything.</p>
                  {gm.needsReconnect && <Link href="/gmail" className="btn btn-primary w-fit">Reconnect Gmail</Link>}
                  <GmailDisconnect />
                  <p className="text-xs text-muted">Disconnecting takes the permission back at Google and deletes the emails Hemi brought in from Gmail, with their results and drafts. Emails you pasted or uploaded stay.</p>
                </div>
              ) : (
                <p className="text-sm text-muted">{gm.full ? "Gmail beta is full: paste or upload your emails instead." : <>Gmail is not connected. <Link href="/gmail" className="font-semibold underline">Connect Gmail (beta)</Link>, or paste and upload emails instead.</>}</p>
              )}
            </section>
          )}
          {user && <section className="card p-5 sm:p-6"><h2 className="mb-3 text-lg font-extrabold">Your data</h2><DangerZone /></section>}
          <section className="card p-5 sm:p-6">
            <h2 className="mb-3 text-lg font-extrabold">Safety rules</h2>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
              <li>Every email is untrusted data. Instructions written inside an email are ignored and flagged.</li>
              <li>Links and attachments are never opened. Links are shown defanged.</li>
              <li>Hemi never sends email. You approve and send every reply yourself.</li>
              <li>No reply drafts for scams or spam.</li>
              <li>Missing details show “Not stated”. Hemi never invents a value.</li>
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
