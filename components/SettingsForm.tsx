"use client";
import { useState } from "react";
import type { Settings } from "@/lib/types";

export default function SettingsForm({ initial }: { initial: Settings }) {
  const [s, setS] = useState(initial);
  const [msg, setMsg] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) });
    const j = await res.json();
    setMsg(res.ok ? "Saved. New drafts will use these details." : j.error);
  }
  const field = (k: keyof Settings, label: string) => (
    <div>
      <label htmlFor={k} className="mb-1 block text-sm font-semibold">{label}</label>
      <input id={k} value={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.value })} className="w-full rounded-xl border border-line bg-sunken px-3.5 py-2.5 outline-none focus:border-brand" />
    </div>
  );
  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {field("managerName", "Your name")}
      {field("agencyName", "Agency name")}
      {field("signature", "Email signature line")}
      <div className="flex items-center gap-3"><button className="btn btn-primary" type="submit">Save</button><span role="status" className="text-sm text-muted">{msg}</span></div>
    </form>
  );
}
