"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const KINDS = [
  ["brand", "Brand deals", "Sponsorship and collaboration offers for a creator"],
  ["clients", "Client emails", "Requests and enquiries from clients"],
  ["general", "A bit of everything", "General incoming email"],
] as const;

export default function OnboardingForm({ defaultName }: { defaultName: string }) {
  const router = useRouter();
  const [name, setName] = useState(defaultName);
  const [kind, setKind] = useState<string>("brand");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/onboarding", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, kind }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (r?.ok) router.push("/inbox");
    else setErr(j.error ?? "Something went wrong.");
  }
  return (
    <form onSubmit={submit} className="card mt-6 flex flex-col gap-5 p-5">
      <div>
        <label htmlFor="ob-name" className="mb-1 block text-sm font-bold">Your name</label>
        <input id="ob-name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="w-full rounded-xl border border-line bg-sunken px-3 py-2.5 outline-none focus:border-brand" />
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-bold">What kind of emails do you get?</legend>
        <div className="flex flex-col gap-2">
          {KINDS.map(([v, t, d]) => (
            <label key={v} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${kind === v ? "border-brand bg-brand/10" : "border-line hover:bg-sunken"}`}>
              <input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v)} className="mt-1 accent-[#6D5EF6]" />
              <span><span className="block font-bold">{t}</span><span className="text-sm text-muted">{d}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Continue to my inbox"}</button>
        {err && <span role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</span>}
      </div>
    </form>
  );
}
