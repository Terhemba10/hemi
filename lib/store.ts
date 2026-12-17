/**
 * Everything the user changes lives in Postgres (Neon in production, PGlite locally):
 * drafts, approvals, settings, AI results (the cache) and, for signed-in users only, pasted emails.
 * Sample-email results are shared by everyone, because the sample data is the same for everyone.
 */
import { db } from "./db";
import { DEFAULT_SETTINGS } from "./settings-default";
import type { Analysis, DraftState, Email, Settings } from "./types";
import type { Viewer } from "./viewer";

export { DEFAULT_SETTINGS };

const SANDBOX_KEEP_DAYS = 7;

export async function getSettings(v: Viewer): Promise<Settings> {
  const rows = await (await db()).query<{ data: Partial<Settings> }>("SELECT data FROM settings WHERE owner = $1", [v.owner]);
  return { ...DEFAULT_SETTINGS, ...(rows[0]?.data ?? {}) };
}
export async function saveSettings(v: Viewer, s: Settings) {
  await (await db()).query(
    `INSERT INTO settings (owner, data) VALUES ($1, $2::jsonb) ON CONFLICT (owner) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [v.owner, JSON.stringify(s)],
  );
  await cleanupSandbox();
}

/** Results for this viewer. Order of trust: saved offline result < shared live AI result < the viewer's own results. */
export async function getAnalyses(v: Viewer): Promise<Record<string, Analysis>> {
  const rows = await (await db()).query<{ scope: string; email_id: string; kind: string; data: Analysis }>(
    "SELECT scope, email_id, kind, data FROM analyses WHERE scope = 'shared' OR scope = $1",
    [v.owner],
  );
  const rank = (r: { scope: string; kind: string }) => (r.scope !== "shared" ? 2 : r.kind === "live" ? 1 : 0);
  const out: Record<string, { r: number; a: Analysis }> = {};
  for (const r of rows) {
    const k = rank(r);
    if (!out[r.email_id] || out[r.email_id].r <= k) out[r.email_id] = { r: k, a: r.data };
  }
  return Object.fromEntries(Object.entries(out).map(([id, x]) => [id, x.a]));
}

/** Only real AI results are cached. Sample emails share one cache; pasted emails are cached per user. */
export async function saveAnalysis(v: Viewer, a: Analysis, shared: boolean) {
  await (await db()).query(
    `INSERT INTO analyses (scope, email_id, kind, data) VALUES ($1, $2, 'live', $3::jsonb)
     ON CONFLICT (scope, email_id, kind) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [shared ? "shared" : v.owner, a.emailId, JSON.stringify(a)],
  );
}

export async function getDrafts(v: Viewer): Promise<Record<string, DraftState>> {
  const rows = await (await db()).query<{ email_id: string; text: string; status: string; updated_at: string | Date }>(
    "SELECT email_id, text, status, updated_at FROM drafts WHERE owner = $1",
    [v.owner],
  );
  return Object.fromEntries(rows.map((r) => [r.email_id, { emailId: r.email_id, text: r.text, status: r.status === "approved" ? "approved" : "draft", updatedAt: new Date(r.updated_at).toISOString() } as DraftState]));
}
export async function saveDraft(v: Viewer, d: DraftState) {
  await (await db()).query(
    `INSERT INTO drafts (owner, email_id, text, status) VALUES ($1, $2, $3, $4)
     ON CONFLICT (owner, email_id) DO UPDATE SET text = EXCLUDED.text, status = EXCLUDED.status, updated_at = now()`,
    [v.owner, d.emailId, d.text, d.status],
  );
  await cleanupSandbox();
}

/** Pasted emails are kept only for signed-in users. The sandbox never stores them. */
export async function getPasted(v: Viewer): Promise<Email[]> {
  if (v.kind !== "user") return [];
  const rows = await (await db()).query<{ data: Email }>("SELECT data FROM pasted_emails WHERE owner = $1 ORDER BY created_at DESC", [v.owner]);
  return rows.map((r) => ({ ...r.data, pasted: true }));
}
export async function savePasted(v: Viewer, e: Email) {
  if (v.kind !== "user") throw new Error("The sandbox does not store pasted emails.");
  await (await db()).query(
    `INSERT INTO pasted_emails (owner, id, data) VALUES ($1, $2, $3::jsonb) ON CONFLICT (owner, id) DO UPDATE SET data = EXCLUDED.data`,
    [v.owner, e.id, JSON.stringify(e)],
  );
}

/** Sandbox rows (made-up data) are deleted after a week; old usage counters are dropped too. */
export async function cleanupSandbox() {
  if (Math.random() > 0.05) return; // cheap: about one write in twenty does the housekeeping
  const d = await db();
  await d.query(`DELETE FROM drafts WHERE owner LIKE 'visitor:%' AND updated_at < now() - ($1 || ' days')::interval`, [String(SANDBOX_KEEP_DAYS)]);
  await d.query(`DELETE FROM settings WHERE owner LIKE 'visitor:%' AND updated_at < now() - ($1 || ' days')::interval`, [String(SANDBOX_KEEP_DAYS)]);
  await d.query(`DELETE FROM usage_counters WHERE day < current_date - 2`);
  await d.query(`DELETE FROM sessions WHERE expires_at < now()`);
  await d.query(`DELETE FROM login_tokens WHERE expires_at < now()`);
}
