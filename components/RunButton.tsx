"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function RunButton({ emailId, label }: { emailId?: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function run() {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(emailId ? { emailId } : { all: true }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Failed");
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button className="btn btn-primary" onClick={run} disabled={busy}>{busy ? "Analysing…" : label}</button>
      {err && <span role="alert" className="text-xs text-red-600 dark:text-red-300">{err}</span>}
    </span>
  );
}
