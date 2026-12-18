"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Shown before a user's first real AI analysis while Hemi runs on the free Gemini plan. */
export default function ConsentCard({ text }: { text: string }) {
  const router = useRouter();
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function accept() {
    setBusy(true);
    setErr("");
    const r = await fetch("/api/consent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accepted: true }) }).catch(() => null);
    setBusy(false);
    if (r?.ok) router.refresh();
    else setErr("Could not save your choice. Please try again.");
  }
  return (
    <section aria-labelledby="consent-h" className="mb-6 rounded-2xl border border-accent/70 bg-gradient-to-br from-accent/25 via-accent/10 to-transparent dark:from-accent/10 dark:via-accent/5 p-5">
      <h2 id="consent-h" className="text-lg font-extrabold">Before Hemi uses AI on your emails</h2>
      <p className="mt-2 text-[15px]">{text}</p>
      <p className="mt-2 text-sm text-muted dark:text-[#cfcbea]">Obvious personal details (email address names, phone numbers, long digit strings) are removed before text is sent, and put back in the result. Until you accept, Hemi only runs its offline safety checks on your emails.</p>
      <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm font-semibold">
        <input type="checkbox" className="mt-0.5 h-5 w-5 accent-[#6D5EF6]" checked={ok} onChange={(e) => setOk(e.target.checked)} />
        <span>I understand, and I agree to send text of the emails I choose to analyse to Google&apos;s free Gemini API.</span>
      </label>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary" disabled={!ok || busy} onClick={accept}>{busy ? "Saving…" : "Continue"}</button>
        <span className="text-xs text-muted dark:text-[#cfcbea]">You can keep using the offline analyzer and the sample emails without agreeing.</span>
        {err && <span role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</span>}
      </div>
    </section>
  );
}
