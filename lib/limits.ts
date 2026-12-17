/**
 * Cost protection. Daily counters live in Postgres and are incremented atomically,
 * so two requests at the same moment cannot both slip under a limit.
 * Scopes: per signed-in user or sandbox visitor, per IP (hashed), and one global daily cap.
 */
import { createHash } from "node:crypto";
import { db } from "./db";
import type { Viewer } from "./viewer";

const num = (k: string, d: number) => (process.env[k] && !Number.isNaN(+process.env[k]!) ? +process.env[k]! : d);
export const limits = () => ({
  visitor: num("LIMIT_VISITOR_DAILY", 8),
  ip: num("LIMIT_IP_DAILY", 25),
  global: num("LIMIT_GLOBAL_DAILY", 200),
  byoIp: num("LIMIT_BYO_IP_DAILY", 100),
});

/** IPs are stored only as a salted hash. */
export const ipKey = (ip: string) => createHash("sha256").update((process.env.IP_HASH_SALT ?? "hemi-dev-salt") + ip).digest("hex").slice(0, 32);

/** Adds 1 to a counter unless it is already at the limit. Returns false at the limit. One atomic statement. */
export async function bump(scope: string, key: string, limit: number): Promise<boolean> {
  if (limit <= 0) return false; // the first INSERT of a day would otherwise ignore the limit
  const rows = await (await db()).query(
    `INSERT INTO usage_counters (day, scope, key, count) VALUES (current_date, $1, $2, 1)
     ON CONFLICT (day, scope, key) DO UPDATE SET count = usage_counters.count + 1
     WHERE usage_counters.count < $3 RETURNING count`,
    [scope, key, limit],
  );
  return rows.length > 0;
}
export async function unbump(scope: string, key: string) {
  await (await db()).query("UPDATE usage_counters SET count = GREATEST(count - 1, 0) WHERE day = current_date AND scope = $1 AND key = $2", [scope, key]);
}
async function used(scope: string, key: string): Promise<number> {
  const r = await (await db()).query<{ count: number }>("SELECT count FROM usage_counters WHERE day = current_date AND scope = $1 AND key = $2", [scope, key]);
  return r[0]?.count ?? 0;
}

export type Reservation = { ok: true; release: () => Promise<void> } | { ok: false; scope: "visitor" | "ip" | "global"; message: string };

const RESET = "Counters reset at 00:00 UTC.";

/** Takes one AI analysis from every budget that applies. With the visitor's own key only the IP budget applies. */
export async function reserve(v: Viewer, ipHashKey: string, ownKey: boolean): Promise<Reservation> {
  const L = limits();
  const taken: [string, string][] = [];
  const release = async () => {
    for (const [s, k] of taken.splice(0)) await unbump(s, k);
  };
  const take = async (scope: string, key: string, limit: number) => {
    if (!(await bump(scope, key, limit))) return false;
    taken.push([scope, key]);
    return true;
  };
  if (ownKey) {
    if (!(await take("ip-own-key", ipHashKey, L.byoIp))) return { ok: false, scope: "ip", message: `Too many analyses from this network today, even with your own key. ${RESET}` };
    return { ok: true, release };
  }
  if (!(await take("ip", ipHashKey, L.ip))) return { ok: false, scope: "ip", message: `This network has used its ${L.ip} free AI analyses for today. Saved results are still available. ${RESET} You can also paste your own Gemini key to keep going.` };
  if (!(await take("visitor", v.owner, L.visitor))) {
    await release();
    return { ok: false, scope: "visitor", message: `You have used your ${L.visitor} free AI analyses for today. Saved results are still available. ${RESET} You can also paste your own Gemini key to keep going.` };
  }
  if (!(await take("global", "all", L.global))) {
    await release();
    return { ok: false, scope: "global", message: `Hemi's free AI budget for today is used up (${L.global} analyses across all visitors). Saved results are still available. ${RESET} You can also paste your own Gemini key.` };
  }
  return { ok: true, release };
}

export async function usageToday(v: Viewer, ipHashKey: string) {
  const L = limits();
  const [visitor, ip, global] = await Promise.all([used("visitor", v.owner), used("ip", ipHashKey), used("global", "all")]);
  return { visitor: { used: visitor, limit: L.visitor }, ip: { used: ip, limit: L.ip }, global: { used: global, limit: L.global } };
}
