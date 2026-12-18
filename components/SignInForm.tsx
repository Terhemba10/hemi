"use client";
import { useState } from "react";

export default function SignInForm({ google, email, devLink }: { google: boolean; email: boolean; devLink: boolean }) {
  const [addr, setAddr] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "busy" | "sent" | "error"; msg?: string; link?: string }>({ kind: "idle" });
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState({ kind: "busy" });
    const r = await fetch("/api/auth/email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: addr }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok) setState({ kind: "sent", link: j.devLink });
    else setState({ kind: "error", msg: j.error ?? "Could not send the link." });
  }
  return (
    <div className="flex flex-col gap-5">
      {google ? <a href="/api/auth/google" className="btn btn-ghost !py-3 !text-base">Continue with Google</a> : <p className="text-sm text-muted">Google sign-in is not set up on this deployment.</p>}
      {(email || devLink) ? (
        <form onSubmit={send} className="flex flex-col gap-2">
          <label htmlFor="email" className="text-sm font-semibold">Or get a sign-in link by email</label>
          <input id="email" type="email" required autoComplete="email" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="you@example.com" className="rounded-xl border border-line bg-sunken px-3 py-2.5 outline-none focus:border-brand" />
          <button type="submit" className="btn btn-primary" disabled={state.kind === "busy"}>{state.kind === "busy" ? "Sending…" : "Email me a link"}</button>
          {state.kind === "sent" && (
            <p role="status" className="text-sm text-muted">
              {state.link ? <>Local development: no email provider is set, so here is your link: <a className="break-all underline" href={state.link}>open sign-in link</a></> : "If that address can receive mail, a link is on its way. It works once and expires in 15 minutes."}
            </p>
          )}
          {state.kind === "error" && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{state.msg}</p>}
        </form>
      ) : (
        <p className="text-sm text-muted">Email-link sign-in is not set up on this deployment.</p>
      )}
    </div>
  );
}
