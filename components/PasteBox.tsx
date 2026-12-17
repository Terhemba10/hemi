"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { aiHeaders } from "@/lib/client-key";
import PasteResult, { type SandboxResult } from "./PasteResult";

export default function PasteBox({ creators, live, sandbox }: { creators: { id: string; name: string }[]; live: boolean; sandbox: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<SandboxResult | null>(null);
  const [f, setF] = useState({ creatorId: creators[0]?.id ?? "", fromName: "", fromAddress: "", replyTo: "", subject: "", attachments: "", body: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/paste", { method: "POST", headers: aiHeaders(), body: JSON.stringify(f) });
      const j = await res.json();
      if (j.sandbox) return setResult(j);
      if (!res.ok) throw new Error(j.error ?? "Failed");
      router.push(`/inbox/${j.id}`);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  const input = "w-full rounded-xl border border-line bg-sunken px-3 py-2 text-sm outline-none focus:border-brand";
  const label = "mb-1 block text-xs font-semibold text-muted";
  return (
    <section className="card mb-6 p-4 sm:p-5" aria-label="Analyse a new email">
      <button className="flex w-full items-center justify-between text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          <span className="text-base font-extrabold">Analyse a new email</span>
          <span className="ml-2 text-sm text-muted">Paste a made-up email and Hemi {live ? "analyses it live with AI" : "runs only its safety checks (no AI is available), writes no reply and cannot judge it reliably"}.{sandbox && " In the sandbox nothing you paste is stored."}</span>
        </span>
        <span className="text-muted" aria-hidden>{open ? "−" : "+"}</span>
      </button>
      {open && (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div><label className={label} htmlFor="pb-creator">For creator</label><select id="pb-creator" className={input} value={f.creatorId} onChange={set("creatorId")}>{creators.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label className={label} htmlFor="pb-subject">Subject</label><input id="pb-subject" className={input} value={f.subject} onChange={set("subject")} /></div>
          <div><label className={label} htmlFor="pb-name">Sender name</label><input id="pb-name" className={input} value={f.fromName} onChange={set("fromName")} /></div>
          <div><label className={label} htmlFor="pb-addr">Sender email address *</label><input id="pb-addr" className={input} value={f.fromAddress} onChange={set("fromAddress")} placeholder="name@brand.com" required /></div>
          <div><label className={label} htmlFor="pb-reply">Reply-To (optional)</label><input id="pb-reply" className={input} value={f.replyTo} onChange={set("replyTo")} /></div>
          <div><label className={label} htmlFor="pb-att">Attachment file names (optional, comma separated)</label><input id="pb-att" className={input} value={f.attachments} onChange={set("attachments")} /></div>
          <div className="sm:col-span-2"><label className={label} htmlFor="pb-body">Email text *</label><textarea id="pb-body" rows={8} className={input} value={f.body} onChange={set("body")} required /></div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Analysing…" : "Analyse email"}</button>
            <span className="text-xs text-muted">Use made-up emails only. Links and attachments are never opened.</span>
            {err && <span role="alert" className="text-sm text-red-600 dark:text-red-300">{err}</span>}
          </div>
        </form>
      )}
      {open && result && <PasteResult r={result} />}
    </section>
  );
}
