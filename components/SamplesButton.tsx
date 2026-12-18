"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, jsonBody } from "@/lib/client-fetch";

/** Optional: put the made-up sample emails into this inbox (marked "Sample"), or take them out again with one click. */
export default function SamplesButton({ loaded, small }: { loaded: boolean; small?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function go() {
    setBusy(true);
    setErr("");
    const r = await api("/api/samples", jsonBody({ action: loaded ? "remove" : "load" }));
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    router.refresh();
  }
  return (
    <>
    <button type="button" onClick={go} disabled={busy} className={`btn btn-ghost ${small ? "!px-3 !py-1.5 !text-xs" : ""}`}>
      {busy ? "Working…" : loaded ? "Remove samples" : "Load sample emails"}
    </button>
    {err && <span role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">{err}</span>}
    </>
  );
}
