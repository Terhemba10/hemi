"use client";
import { useState } from "react";
import { aiHeaders } from "@/lib/client-key";
import PasteResult, { type SandboxResult } from "./PasteResult";

export default function OwnerList({ items, creators }: { items: { id: string; from: string; subject: string }[]; creators: { id: string; name: string }[] }) {
  const [creator, setCreator] = useState(creators[0]?.id ?? "maya");
  const [res, setRes] = useState<Record<string, SandboxResult | string>>({});
  const [busy, setBusy] = useState("");
  async function run(id: string) {
    setBusy(id);
    const r = await fetch("/api/owner/analyze", { method: "POST", headers: aiHeaders(), body: JSON.stringify({ id, creatorId: creator }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setRes((p) => ({ ...p, [id]: j.sandbox ? j : j.error ?? "Failed" }));
    setBusy("");
  }
  if (!items.length) return <div className="card p-8 text-center text-muted">No messages under that label yet.</div>;
  return (
    <div className="flex flex-col gap-4">
      <label className="text-sm text-muted">Analyse as creator: <select className="ml-2 rounded-lg border border-line bg-sunken px-2 py-1" value={creator} onChange={(e) => setCreator(e.target.value)}>{creators.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      {items.map((m) => (
        <section key={m.id} className="card p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1"><div className="truncate font-bold">{m.subject}</div><div className="truncate text-xs text-muted">{m.from}</div></div><button type="button" className="btn btn-primary" disabled={busy === m.id} onClick={() => run(m.id)}>{busy === m.id ? "Analysing…" : "Analyse"}</button></div>
          {typeof res[m.id] === "string" && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-300">{res[m.id] as string}</p>}
          {res[m.id] && typeof res[m.id] !== "string" && <PasteResult r={res[m.id] as SandboxResult} />}
        </section>
      ))}
    </div>
  );
}
