import SettingsForm from "@/components/SettingsForm";
import ThemeToggle from "@/components/ThemeToggle";
import { PageHeader } from "@/components/ui";
import { MODEL } from "@/lib/model";
import { dataSourceLabel } from "@/lib/data";
import { hasApiKey } from "@/lib/pipeline";
import { getSettings } from "@/lib/store";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default function SettingsPage() {
  const live = hasApiKey();
  return (
    <>
      <PageHeader title="Settings" subtitle="Your details for reply drafts, plus how Hemi is running." />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5 sm:p-6"><h2 className="mb-4 text-lg font-extrabold">Your details</h2><SettingsForm initial={getSettings()} /></section>
        <div className="flex flex-col gap-6">
          <section className="card p-5 sm:p-6">
            <h2 className="mb-3 text-lg font-extrabold">AI mode</h2>
            <p className="text-[15px]">{live ? <><b className="text-emerald-700 dark:text-emerald-300">Live.</b> An API key was found on the server. Model: <code className="font-mono text-sm">{MODEL}</code>.</> : <><b>Demo mode.</b> No <code className="font-mono text-sm">ANTHROPIC_API_KEY</code> in <code className="font-mono text-sm">.env.local</code>, so saved sample results are shown.</>}</p>
            <p className="mt-2 text-sm text-muted">The key is only ever read on the server and is never shown or sent to the browser. Data source: {dataSourceLabel()}.</p>
          </section>
          <section className="card p-5 sm:p-6">
            <h2 className="mb-3 text-lg font-extrabold">Appearance</h2>
            <p className="mb-3 text-sm text-muted">Light by default. Your choice is remembered on this device.</p>
            <ThemeToggle />
          </section>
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
