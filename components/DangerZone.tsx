"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, jsonBody } from "@/lib/client-fetch";

/** Export my data, and Delete my account with a confirmation step. */
export default function DangerZone() {
  const router = useRouter();
  const [step, setStep] = useState<0 | 1>(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [wipe, setWipe] = useState<"idle" | "ask" | "busy" | "done">("idle");
  const [wipeErr, setWipeErr] = useState("");
  async function wipeAll() {
    setWipe("busy");
    setWipeErr("");
    const r = await api("/api/emails", { method: "DELETE" });
    setWipe(r.ok ? "done" : "idle");
    if (r.ok) router.refresh();
    else setWipeErr(r.error);
  }
  async function del() {
    setBusy(true);
    setErr("");
    const r = await api("/api/account/delete", jsonBody({ confirm: text }));
    setBusy(false);
    if (r.ok) {
      router.push("/");
      router.refresh();
    } else setErr(r.error);
  }
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="font-bold">Export my data</h3>
        <p className="mt-1 text-sm text-muted">Download everything Hemi stores about you (account, settings, your emails, results and drafts) as a JSON file.</p>
        <a className="btn btn-ghost mt-2" href="/api/account/export" download="hemi-export.json">Export my data</a>
      </div>
      <div className="rounded-xl border border-red-500/40 bg-red-500/5 p-4">
        <h3 className="font-bold text-red-800 dark:text-red-300">Delete all my emails</h3>
        <p className="mt-1 text-sm text-muted">Removes every email you added or uploaded, with its results and drafts. Your account and settings stay.</p>
        {wipe === "ask" || wipe === "busy" ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm" role="alertdialog" aria-label="Confirm delete all emails">
            <span className="font-semibold">Delete all your emails? This cannot be undone.</span>
            <button type="button" className="btn !bg-red-700 !text-white" disabled={wipe === "busy"} onClick={wipeAll}>{wipe === "busy" ? "Deleting…" : "Yes, delete all"}</button>
            <button type="button" className="btn btn-ghost" disabled={wipe === "busy"} onClick={() => setWipe("idle")}>Cancel</button>
          </div>
        ) : (
          <button type="button" className="btn btn-ghost mt-2 !border-red-500/50 !text-red-800 dark:!text-red-300" onClick={() => setWipe("ask")}>Delete all my emails</button>
        )}
        {wipeErr && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{wipeErr}</p>}
        {wipe === "done" && <p role="status" className="mt-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">All your emails were deleted.</p>}
      </div>
      <div className="rounded-xl border border-red-500/40 bg-red-500/5 p-4">
        <h3 className="font-bold text-red-800 dark:text-red-300">Delete my account</h3>
        <p className="mt-1 text-sm text-muted">Permanently removes your account and all your emails, results and drafts. This cannot be undone.</p>
        {step === 0 ? (
          <button type="button" className="btn btn-ghost mt-2 !border-red-500/50 !text-red-800 dark:!text-red-300" onClick={() => setStep(1)}>Delete my account…</button>
        ) : (
          <div className="mt-3 flex flex-col gap-2">
            <label htmlFor="del-confirm" className="text-sm font-semibold">Type DELETE to confirm</label>
            <input id="del-confirm" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} className="w-48 rounded-xl border border-line bg-sunken px-3 py-2 outline-none focus:border-red-500" />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn !bg-red-700 !text-white disabled:opacity-50" disabled={text !== "DELETE" || busy} onClick={del}>{busy ? "Deleting…" : "Permanently delete everything"}</button>
              <button type="button" className="btn btn-ghost" onClick={() => { setStep(0); setText(""); }}>Cancel</button>
            </div>
          </div>
        )}
        {err && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
      </div>
    </div>
  );
}
