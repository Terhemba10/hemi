import SettingsForm from "@/components/SettingsForm";
import ThemeToggle from "@/components/ThemeToggle";
import { PageHeader } from "@/components/ui";
import { PROVIDER_LABEL, configuredProviders, modelsFor, type ProviderId } from "@/lib/providers";
import { dataSourceLabel } from "@/lib/data";
import { hasApiKey } from "@/lib/pipeline";
import OwnKeyField from "@/components/OwnKeyField";
import { requireViewer } from "@/lib/auth";
import { getSettings } from "@/lib/store";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const viewer = await requireViewer();
  const live = hasApiKey();
  return (
    <>
      <PageHeader title="Settings" subtitle="Your details for reply drafts, plus how Hemi is running." />
      <OwnKeyField />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5 sm:p-6"><h2 className="mb-4 text-lg font-extrabold">Your details</h2><SettingsForm initial={await getSettings(viewer)} /></section>
        <div className="flex flex-col gap-6">
          <section className="card p-5 sm:p-6">
            <h2 className="mb-3 text-lg font-extrabold">AI providers</h2>
            <p className="text-[15px]">{live ? <><b className="text-emerald-700 dark:text-emerald-300">Live.</b> Tried in this order; the next one is used only if the one before fails.</> : <><b>Demo mode.</b> No provider key is set, so saved sample results are shown.</>}</p>
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line text-sm">
              {(["gemini", "groq", "claude"] as ProviderId[]).map((p) => {
                const pos = configuredProviders().indexOf(p);
                return <li key={p} className="flex flex-wrap items-center gap-2 px-3 py-2"><b className="w-16">{PROVIDER_LABEL[p]}</b><code className="font-mono text-xs">{modelsFor(p).join(" → ")}</code><span className={`ml-auto text-xs font-semibold ${pos >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-muted"}`}>{pos >= 0 ? `on · #${pos + 1}` : "no key set"}</span></li>;
              })}
            </ul>
            <p className="mt-3 text-sm text-muted">Keys live in <code className="font-mono">.env.local</code> and are only read on the server. They are never shown or sent to the browser. Data source: {dataSourceLabel()}.</p>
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
