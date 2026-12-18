"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Optional: put the made-up sample emails into this inbox (marked "Sample"), or take them out again with one click. */
export default function SamplesButton({ loaded, small }: { loaded: boolean; small?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    await fetch("/api/samples", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: loaded ? "remove" : "load" }) }).catch(() => null);
    setBusy(false);
    router.refresh();
  }
  return (
    <button type="button" onClick={go} disabled={busy} className={`btn btn-ghost ${small ? "!px-3 !py-1.5 !text-xs" : ""}`}>
      {busy ? "Working…" : loaded ? "Remove samples" : "Load sample emails"}
    </button>
  );
}
