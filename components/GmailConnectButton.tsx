"use client";
import { useState } from "react";

/**
 * Starts the Google connection. It is a fetch + navigation, not a form post: the site's Content-Security-Policy has
 * `form-action 'self'`, and browsers apply that to the redirect after a form post, which silently blocked the jump to Google.
 */
export default function GmailConnectButton({ label = "Continue to Google" }: { label?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function go() {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/gmail/start", { method: "POST", headers: { accept: "application/json" } });
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (r.ok && j.url) {
        window.location.assign(j.url);
        return;
      }
      setErr(j.error || (r.status === 401 ? "Please sign in again, then try once more." : `Could not start the Google connection (error ${r.status}). Please try again.`));
    } catch {
      setErr("Could not reach Hemi. Check your connection and try again.");
    }
    setBusy(false);
  }
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={go} disabled={busy}>{busy ? "Opening Google…" : label}</button>
      {err && <p role="alert" className="basis-full rounded-lg border border-red-500/50 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-800 dark:text-red-300">{err}</p>}
    </>
  );
}
