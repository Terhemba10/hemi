"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { parseEmailFile } from "@/lib/email-file";
import { aiHeaders } from "@/lib/client-key";

export default function PasteBox({ consented, prominent }: { consented: boolean; prominent?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState<{ id: string; text: string } | null>(null);
  const [f, setF] = useState({ fromName: "", fromAddress: "", replyTo: "", subject: "", attachments: "", body: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErr("");
    if (file.size > 200_000) return setErr("That file is too large (200 KB maximum).");
    if (!/\.(txt|eml|text)$/i.test(file.name) && !file.type.startsWith("text/") && file.type !== "message/rfc822") return setErr("Upload a plain-text email: .txt or .eml. For other documents, copy the text and paste it.");
    const text = await file.text();
    setF({ ...f, ...parseEmailFile(text) });
    setOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setNotice(null);
    try {
      const res = await fetch("/api/paste", { method: "POST", headers: aiHeaders(), body: JSON.stringify(f) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Something went wrong.");
      if (j.aiUsed === false && j.notice) return setNotice({ id: j.id, text: j.notice });
      router.push(`/inbox/${j.id}`);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const input = "w-full rounded-xl border border-line bg-sunken px-3 py-2 text-sm outline-none focus:border-brand";
  const label = "mb-1 block text-xs font-semibold text-muted";
  return (
    <section id="add-email" className="card mb-6 p-4 sm:p-5" aria-label="Add an email">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-base font-extrabold">Add an email</div>
          <p className="text-sm text-muted">{consented ? "Hemi analyses it with AI." : "Until you accept the free-mode notice, only the offline safety checks run."} Saved encrypted, for you only.</p>
        </div>
        <button type="button" className={`btn ${prominent ? "btn-primary" : "btn-ghost"}`} onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Close" : "Paste an email"}</button>
        <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>Upload a document</button>
        <input ref={fileRef} type="file" accept=".txt,.eml,.text,text/plain,message/rfc822" className="sr-only" tabIndex={-1} aria-label="Upload an email file (.txt or .eml)" onChange={onFile} />
      </div>
      {err && !open && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
      {open && (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div><label className={label} htmlFor="pb-subject">Subject</label><input id="pb-subject" className={input} value={f.subject} onChange={set("subject")} /></div>
          <div><label className={label} htmlFor="pb-name">Sender name</label><input id="pb-name" className={input} value={f.fromName} onChange={set("fromName")} /></div>
          <div><label className={label} htmlFor="pb-addr">Sender email address *</label><input id="pb-addr" className={input} value={f.fromAddress} onChange={set("fromAddress")} placeholder="name@brand.com" required /></div>
          <div><label className={label} htmlFor="pb-reply">Reply-To (optional)</label><input id="pb-reply" className={input} value={f.replyTo} onChange={set("replyTo")} /></div>
          <div className="sm:col-span-2"><label className={label} htmlFor="pb-att">Attachment file names (optional, comma separated)</label><input id="pb-att" className={input} value={f.attachments} onChange={set("attachments")} /></div>
          <div className="sm:col-span-2"><label className={label} htmlFor="pb-body">Email text *</label><textarea id="pb-body" rows={8} className={input} value={f.body} onChange={set("body")} required /></div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Analysing…" : "Analyse email"}</button>
            <span className="text-xs text-muted">Links and attachments are never opened. Nothing is ever sent.</span>
            {err && <span role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</span>}
          </div>
          {notice && (
            <p role="status" className="rounded-lg border border-accent/60 bg-accent/15 px-3 py-2 text-sm sm:col-span-2">
              {notice.text} <Link className="font-bold underline" href={`/inbox/${notice.id}`}>Open the saved email (offline safety checks)</Link>
            </p>
          )}
        </form>
      )}
    </section>
  );
}
