"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Disconnect Gmail with one confirmation. Revokes the permission at Google and deletes every Gmail-synced email; pasted and uploaded emails stay. */
export default function GmailDisconnect() {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "ask" | "busy" | "done">("idle");
  const [err, setErr] = useState("");
  async function go() {
    setStep("busy");
    setErr("");
    const r = await fetch("/api/gmail/disconnect", { method: "POST" }).catch(() => null);
    if (r?.ok) {
      setStep("done");
      router.push("/gmail");
      router.refresh();
    } else {
      setStep("ask");
      setErr("Could not disconnect. Please try again.");
    }
  }
  if (step === "done") return <p role="status" className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">Gmail disconnected.</p>;
  return step === "idle" ? (
    <button type="button" className="btn btn-ghost !border-red-500/50 !text-red-800 dark:!text-red-300" onClick={() => setStep("ask")}>Disconnect Gmail</button>
  ) : (
    <div role="alertdialog" aria-label="Confirm disconnect Gmail" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-semibold">Disconnect Gmail and delete the emails it brought in? Pasted and uploaded emails stay.</span>
      <button type="button" className="btn !bg-red-700 !text-white" onClick={go} disabled={step === "busy"}>{step === "busy" ? "Disconnecting…" : "Yes, disconnect"}</button>
      <button type="button" className="btn btn-ghost" onClick={() => setStep("idle")} disabled={step === "busy"}>Cancel</button>
      {err && <span role="alert" className="text-red-700 dark:text-red-300">{err}</span>}
    </div>
  );
}
