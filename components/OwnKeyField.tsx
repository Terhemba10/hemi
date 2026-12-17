"use client";
import { useEffect, useState } from "react";
import { getOwnKey, setOwnKey } from "@/lib/client-key";

/** Optional: use your own Gemini key. Kept in this browser tab's session only. Never stored on the server, never logged. */
export default function OwnKeyField() {
  const [active, setActive] = useState(false);
  const [val, setVal] = useState("");
  useEffect(() => setActive(!!getOwnKey()), []);
  const save = () => {
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(val.trim())) return;
    setOwnKey(val.trim());
    setVal("");
    setActive(true);
  };
  return (
    <details className="card mb-6 p-4 sm:p-5">
      <summary className="cursor-pointer text-base font-extrabold">Use my own Gemini key {active && <span className="ml-2 rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">in use for this tab</span>}</summary>
      <p className="mt-2 text-sm text-muted">Optional. Your key is held in this browser tab only (session storage) and sent with each analysis request. Hemi&apos;s server uses it for that one request and does not store or log it. Close the tab and it is gone. Free-tier Gemini content may be used by Google to improve its products (see Privacy).</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input type="password" autoComplete="off" spellCheck={false} aria-label="Gemini API key" placeholder={active ? "Key saved for this tab" : "Paste your Gemini API key"} value={val} onChange={(e) => setVal(e.target.value)} className="w-72 max-w-full rounded-xl border border-line bg-sunken px-3 py-2 text-sm outline-none focus:border-brand" />
        <button type="button" className="btn btn-primary" onClick={save} disabled={!val}>Use this key</button>
        {active && <button type="button" className="btn btn-ghost" onClick={() => { setOwnKey(""); setActive(false); }}>Remove</button>}
      </div>
    </details>
  );
}
