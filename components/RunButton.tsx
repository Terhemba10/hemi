"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

interface Status {
  running: boolean;
  total: number;
  done: number;
  failed: number;
  errors: string[];
}

/** Starts a background AI run and shows progress. Each email is analysed once; cached ones are skipped. */
export default function RunButton({ emailId, label, force }: { emailId?: string; label: string; force?: boolean }) {
  const router = useRouter();
  const [st, setSt] = useState<Status | null>(null);
  const [err, setErr] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);

  async function poll() {
    const j = (await (await fetch("/api/analyze")).json()) as Status;
    setSt(j);
    router.refresh();
    if (!j.running) stop();
  }

  async function run() {
    setErr("");
    const res = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emailId, force }) });
    const j = await res.json();
    if (!res.ok) return setErr(j.error ?? "Failed");
    setSt(j);
    stop();
    timer.current = setInterval(poll, 2500);
  }

  const busy = !!st?.running;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button className="btn btn-primary" onClick={run} disabled={busy}>
        {busy ? `Analysing ${st!.done}/${st!.total}…` : label}
      </button>
      {st && !st.running && st.total > 0 && (
        <span role="status" className="text-xs text-muted">
          Done: {st.total - st.failed} analysed{st.failed ? `, ${st.failed} failed` : ""}.
        </span>
      )}
      {st && st.errors.length > 0 && <span role="alert" className="max-w-md text-xs text-red-600 dark:text-red-300">{st.errors[0]}</span>}
      {err && <span role="alert" className="text-xs text-red-600 dark:text-red-300">{err}</span>}
    </span>
  );
}
