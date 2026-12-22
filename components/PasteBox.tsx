"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { aiHeaders, getOwnKey } from "@/lib/client-key";
import { api } from "@/lib/client-fetch";

export default function PasteBox({ consented, prominent }: { consented: boolean; prominent?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState<{ id: string; text: string } | null>(null);
  const [f, setF] = useState({ fromName: "", fromAddress: "", replyTo: "", subject: "", attachments: "", body: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  type Item = { name: string; state: "waiting" | "uploading" | "done" | "error"; msg?: string; id?: string };
  const [items, setItems] = useState<Item[]>([]);
  const [uploading, setUploading] = useState(false);
  const MAX_FILES = 10;
  const MAX_BYTES = 5 * 1024 * 1024;

  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (picked.length === 0) return;
    setErr("");
    if (picked.length > MAX_FILES) return setErr(`You can upload up to ${MAX_FILES} files at a time. You chose ${picked.length}.`);
    setItems(picked.map((f) => ({ name: f.name, state: "waiting" as const })));
    setUploading(true);
    let stop = false;
    for (let i = 0; i < picked.length; i++) {
      const f = picked[i];
      const set = (p: Partial<Item>) => setItems((cur) => cur.map((it, j) => (j === i ? { ...it, ...p } : it)));
      if (!/\.(txt|eml|pdf|docx)$/i.test(f.name)) { set({ state: "error", msg: "Not supported. Use .txt, .eml, .pdf or .docx." }); continue; }
      if (f.size > MAX_BYTES) { set({ state: "error", msg: "Too big (5 MB maximum per file)." }); continue; }
      if (stop) { set({ state: "error", msg: "Skipped: you reached today's allowance. Come back tomorrow." }); continue; }
      set({ state: "uploading" });
      try {
        const fd = new FormData();
        fd.append("file", f);
        const k = getOwnKey();
        const res = await fetch("/api/upload", { method: "POST", headers: k ? { "x-hemi-gemini-key": k } : {}, body: fd });
        if (res.status === 413) { set({ state: "error", msg: "Too big for this server's upload limit (about 4.5 MB). Paste the text instead." }); continue; }
        const j = await res.json().catch(() => ({}));
        const r = j.results?.[0];
        if (!res.ok || !r) { set({ state: "error", msg: j.error ?? "Upload failed. Please try again." }); continue; }
        if (!r.ok) { set({ state: "error", msg: r.error }); continue; }
        if (r.capped) stop = true;
        set({ state: "done", id: r.id, msg: r.aiUsed ? (r.truncated ? "Analysed (long file: the first 8,000 characters were used)." : "Analysed.") : r.notice ?? "Saved with offline safety checks only." });
      } catch {
        set({ state: "error", msg: "Network problem. Please try again." });
      }
    }
    setUploading(false);
    router.refresh();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setNotice(null);
    const r = await api("/api/paste", { method: "POST", headers: aiHeaders(), body: JSON.stringify(f) });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    if (r.data.aiUsed === false && r.data.notice) return setNotice({ id: r.data.id, text: r.data.notice });
    router.push(`/inbox/${r.data.id}`);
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
        <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()} disabled={uploading}>{uploading ? "Uploading…" : "Upload documents"}</button>
                <input ref={fileRef} type="file" multiple accept=".txt,.eml,.pdf,.docx" className="sr-only" tabIndex={-1} aria-label="Upload files (.txt, .eml, .pdf, .docx)" onChange={onFiles} />
      </div>
      <p className="mt-2 text-xs text-muted">Upload .txt, .eml, .pdf or .docx (5 MB each, 10 files at a time). Text is read on the server and the file is not kept. Scanned PDFs have no text: paste the text instead.</p>
      {err && !open && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
      {items.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line text-sm" aria-live="polite">
          {items.map((it, i) => (
            <li key={`${it.name}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <span className="min-w-0 flex-1 truncate font-semibold">{it.name}</span>
              <span className={`text-xs font-semibold ${it.state === "error" ? "text-red-700 dark:text-red-300" : it.state === "done" ? "text-emerald-700 dark:text-emerald-300" : "text-muted"}`}>
                {it.state === "waiting" ? "Waiting…" : it.state === "uploading" ? "Reading and analysing…" : it.msg}
                {it.state === "done" && it.id && <> <Link className="underline" href={`/inbox/${it.id}`}>Open</Link></>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div><label className={label} htmlFor="pb-subject">Subject</label><input id="pb-subject" className={input} value={f.subject} onChange={set("subject")} /></div>
          <div><label className={label} htmlFor="pb-name">Sender name</label><input id="pb-name" className={input} value={f.fromName} onChange={set("fromName")} /></div>
          <div><label className={label} htmlFor="pb-addr">Sender email address *</label><input id="pb-addr" className={input} value={f.fromAddress} onChange={set("fromAddress")} placeholder="name@brand.example" required /></div>
          <div><label className={label} htmlFor="pb-reply">Reply-To (optional)</label><input id="pb-reply" className={input} value={f.replyTo} onChange={set("replyTo")} /></div>
          <div className="sm:col-span-2"><label className={label} htmlFor="pb-att">Attachment file names (optional, comma separated)</label><input id="pb-att" className={input} value={f.attachments} onChange={set("attachments")} /></div>
          <div className="sm:col-span-2"><label className={label} htmlFor="pb-body">Email text *</label><textarea id="pb-body" rows={8} className={input} value={f.body} onChange={set("body")} required />{f.body.length > 8000 && <p className="mt-1 text-xs text-muted" role="status">Long email: only the first 8,000 characters are used.</p>}</div>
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
