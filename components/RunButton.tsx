"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { aiHeaders } from "@/lib/client-key";

/**
 * Analyses emails with AI one request at a time (serverless friendly). Already-analysed emails are free (cached).
 * Stops with a clear message when a daily limit is reached; saved results stay on screen.
 */
export default function RunButton({ emailIds, label }: { emailIds: string[]; label: string }) {
  const router = useRouter();
  const [prog, setProg] = useState<{ done: number; total: number; failed: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; capped: boolean } | null>(null);

  async function run() {
    setBusy(true);
    setMsg(null);
    let done = 0;
    let failed = 0;
    setProg({ done, total: emailIds.length, failed });
    for (const emailId of emailIds) {
      const res = await fetch("/api/analyze", { method: "POST", headers: aiHeaders(), body: JSON.stringify({ emailId }) }).catch(() => null);
      const j = res ? await res.json().catch(() => ({})) : { error: "Network error." };
      if (res?.ok) done++;
      else if (res?.status === 429 && j.capped) {
        setMsg({ text: j.error, capped: true });
        break;
      } else if (res?.status === 403 && j.consent) {
        setMsg({ text: j.error, capped: true });
        router.refresh();
        break;
      } else {
        failed++;
        setMsg({ text: j.error ?? "Failed", capped: false });
        if (res?.status === 503 || res?.status === 401) break;
      }
      setProg({ done, total: emailIds.length, failed });
      router.refresh();
    }
    setProg({ done, total: emailIds.length, failed });
    setBusy(false);
    router.refresh();
  }

  return (
    <span className="inline-flex max-w-xl flex-col items-start gap-1">
      <button type="button" className="btn btn-primary" onClick={run} disabled={busy || emailIds.length === 0}>
        {busy && prog ? `Analysing ${prog.done + prog.failed}/${prog.total}…` : label}
      </button>
      {prog && !busy && <span role="status" className="text-xs text-muted">Done: {prog.done} analysed{prog.failed ? `, ${prog.failed} failed` : ""}.</span>}
      {msg && (
        <span role="alert" className={`rounded-lg px-3 py-2 text-sm ${msg.capped ? "border border-accent/60 bg-accent/15 text-ink dark:text-amber-100" : "text-red-600 dark:text-red-300"}`}>
          {msg.text}
        </span>
      )}
    </span>
  );
}
