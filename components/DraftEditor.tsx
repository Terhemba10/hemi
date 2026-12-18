"use client";
import { useState } from "react";

export default function DraftEditor({ emailId, initialText, initialStatus }: { emailId: string; initialText: string; initialStatus: "draft" | "approved" }) {
  const [text, setText] = useState(initialText);
  const [status, setStatus] = useState(initialStatus);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(next: "draft" | "approved") {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/drafts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emailId, text, status: next }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Could not save");
      setStatus(next);
      setMsg(next === "approved" ? "Approved. Copy it into your email app to send." : "Saved.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMsg("Copied to clipboard.");
    } catch {
      setMsg("Copy failed. Select the text and copy it manually.");
    }
  }

  return (
    <div>
      <label htmlFor={`draft-${emailId}`} className="sr-only">Reply draft</label>
      <textarea
        id={`draft-${emailId}`}
        value={text}
        onChange={(e) => { setText(e.target.value); if (status === "approved") setStatus("draft"); }}
        rows={11}
        className="w-full rounded-xl border border-line bg-sunken p-3.5 text-[15px] leading-relaxed outline-none focus:border-brand"
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary" onClick={() => save("approved")} disabled={busy || !text.trim()}>
          {status === "approved" ? "✓ Approved" : "Approve draft"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => save("draft")} disabled={busy}>Save edits</button>
        <button type="button" className="btn btn-ghost" onClick={copy}>Copy</button>
        <span role="status" className="text-sm text-muted">{msg}</span>
      </div>
      <p className="mt-2 text-xs text-muted">Hemi never sends email. “Approve” only marks this draft as ready for you to send yourself.</p>
    </div>
  );
}
