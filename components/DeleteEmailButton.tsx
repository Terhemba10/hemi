"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const Trash = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
  </svg>
);

/**
 * Delete one of the user's own emails, with its result and drafts. One click to ask, one click to confirm.
 * variant "menu" is the compact row-menu version used in the inbox list.
 */
export default function DeleteEmailButton({ emailId, goHome = true, variant = "button" }: { emailId: string; goHome?: boolean; variant?: "button" | "menu" }) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function del() {
    setBusy(true);
    setErr("");
    const r = await fetch(`/api/emails/${encodeURIComponent(emailId)}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (r?.ok) {
      if (goHome) router.push("/inbox");
      router.refresh();
    } else setErr(r?.status === 404 ? "This email was already deleted." : "Could not delete. Please try again.");
  }
  if (ask)
    return (
      <span role="alertdialog" aria-label="Confirm delete" className={`inline-flex flex-wrap items-center gap-2 text-sm ${variant === "menu" ? "px-2 py-1" : ""}`}>
        <span className="font-semibold">Delete this email, its result and its drafts?</span>
        <button type="button" className="btn !bg-red-700 !text-white" onClick={del} disabled={busy}>
          <Trash />
          {busy ? "Deleting…" : "Yes, delete"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => { setAsk(false); setErr(""); }} disabled={busy}>
          Cancel
        </button>
        {err && <span role="alert" className="text-red-700 dark:text-red-300">{err}</span>}
      </span>
    );
  return (
    <button type="button" className={variant === "menu" ? "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-red-700 hover:bg-sunken dark:text-red-300" : "btn btn-ghost !text-red-700 dark:!text-red-300"} onClick={() => setAsk(true)}>
      <Trash />
      Delete
    </button>
  );
}
