import { headers } from "next/headers";
import { clientIp } from "@/lib/guard";
import { ipKey, usageToday } from "@/lib/limits";
import { hasApiKey } from "@/lib/pipeline";
import type { Viewer } from "@/lib/viewer";

/** Says plainly what is running, and how much of today's free AI budget is left. */
export default async function ModeBanner({ viewer }: { viewer: Viewer }) {
  const live = hasApiKey();
  const u = await usageToday(viewer, ipKey(clientIp(await headers())));
  const left = Math.max(0, Math.min(u.visitor.limit - u.visitor.used, u.ip.limit - u.ip.used, u.global.limit - u.global.used));
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line bg-sunken px-4 py-2.5 text-sm">
      <span className={`rounded-md px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide ${viewer.kind === "sandbox" ? "bg-accent text-ink" : "bg-brand/15 text-brand-dark dark:text-white"}`}>{viewer.kind === "sandbox" ? "Sandbox" : "Signed in"}</span>
      <span>Made-up sample data. Results marked “Saved demo result” cost nothing and involve no AI.</span>
      <span className="ml-auto text-muted">{live ? `Free AI analyses left today: ${left}` : "No AI key on this server: saved results only"} · <a className="underline" href="/privacy">Privacy</a></span>
    </div>
  );
}
