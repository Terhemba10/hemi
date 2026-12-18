"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

const ago = (iso: string | null) => {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};

/** Gmail status line for the inbox: last synced time, a Refresh button, and a sync when the inbox is opened. Never calls an AI. */
export default function GmailSync({ lastSyncedAt, needsReconnect }: { lastSyncedAt: string | null; needsReconnect: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(lastSyncedAt);
  const [msg, setMsg] = useState<{ text: string; bad: boolean; reconnect?: boolean } | null>(needsReconnect ? { text: "Gmail needs to be reconnected.", bad: true, reconnect: true } : null);
  const started = useRef(false);

  const sync = useCallback(async () => {
    setBusy(true);
    const res = await fetch("/api/gmail/sync", { method: "POST" }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (res?.ok) {
      setLast(j.lastSyncedAt ?? new Date().toISOString());
      setMsg({ text: j.added ? `${j.added} new email${j.added === 1 ? "" : "s"} from Gmail.${j.more ? " More are waiting: press Refresh again." : ""}` : "No new emails.", bad: false });
      if (j.added) router.refresh();
    } else setMsg({ text: j.error ?? "Could not sync Gmail.", bad: true, reconnect: !!j.reconnect });
  }, [router]);

  useEffect(() => {
    if (started.current || needsReconnect) return;
    started.current = true;
    const recent = lastSyncedAt && Date.now() - new Date(lastSyncedAt).getTime() < 60_000;
    if (!recent) void sync(); // sync when the inbox is opened (unless it just synced)
  }, [lastSyncedAt, needsReconnect, sync]);

  return (
    <section className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm" aria-label="Gmail sync">
      <span className="rounded-md bg-brand/10 px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide text-brand-dark dark:bg-brand/25 dark:text-white">Gmail beta</span>
      <span className="text-muted">Last synced {busy ? "…" : ago(last)}</span>
      <button type="button" className="btn btn-ghost !py-1" onClick={sync} disabled={busy || needsReconnect}>{busy ? "Syncing…" : "Refresh"}</button>
      {msg && (
        <span role="status" className={`min-w-0 flex-1 ${msg.bad ? "text-red-700 dark:text-red-300" : "text-muted"}`}>
          {msg.text} {msg.reconnect && <Link href="/gmail" className="font-semibold underline">Reconnect Gmail</Link>}
        </span>
      )}
    </section>
  );
}
