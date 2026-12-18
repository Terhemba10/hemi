import { headers } from "next/headers";
import { clientIp } from "@/lib/guard";
import { ipKey, limits, usageToday } from "@/lib/limits";
import { geminiPlan } from "@/lib/plan";
import { hasApiKey } from "@/lib/pipeline";
import { isUser, type Viewer } from "@/lib/viewer";

/** Says plainly what is running, and how much of today's AI allowance is left. */
export default async function ModeBanner({ viewer }: { viewer: Viewer }) {
  if (!isUser(viewer))
    return (
      <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-accent/60 bg-accent/15 px-4 py-2.5 text-sm">
        <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide text-ink">Demo</span>
        <span>Sample emails with saved results. Nothing here is stored, and no AI runs.</span>
      </div>
    );
  const live = hasApiKey();
  const u = await usageToday(viewer, ipKey(clientIp(await headers())));
  const plan = geminiPlan();
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line bg-gradient-to-r from-brand/10 via-surface to-accent/10 dark:to-accent/5 px-4 py-2.5 text-sm">
      <span className="rounded-md bg-brand px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide text-white">{plan === "free" ? "Free mode" : "Paid API"}</span>
      <span className="font-semibold">{live ? `${u.left} of ${limits().user} analyses left today` : "No AI key on this server: offline checks only"}</span>
      <span className="ml-auto text-muted dark:text-[#cfcbea]">Nothing is ever sent for you · <a className="underline" href="/privacy">Privacy</a></span>
    </div>
  );
}
