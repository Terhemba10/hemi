/**
 * Everything a user changes lives in Postgres and belongs to a user_id (deleted with the user).
 * Email bodies, AI results and drafts are encrypted at rest (lib/crypto.ts).
 * Every function takes the signed-in viewer and filters by their user id: another user's rows can not be reached.
 * Demo viewers have no rows and can not write anything.
 */
import { cleanBrand } from "./parse";
import { db } from "./db";
import { decrypt, decryptJson, encrypt, encryptJson } from "./crypto";
import { DEFAULT_SETTINGS } from "./settings-default";
import type { Analysis, Creator, DraftState, Email, Settings } from "./types";
import { isUser, type EmailKind, type Viewer } from "./viewer";

export { DEFAULT_SETTINGS };
export const CONSENT_VERSION = "free-2026-12";

export class DemoWriteError extends Error {
  constructor() {
    super("The demo is read-only: nothing is stored.");
  }
}
const uid = (v: Viewer) => {
  if (!isUser(v)) throw new DemoWriteError();
  return v.id;
};

export interface Profile { name: string; kind: EmailKind; onboarded: boolean; consentAt: string | null; email: string }

export async function getProfile(v: Viewer): Promise<Profile | null> {
  if (!isUser(v)) return null;
  const r = await (await db()).query<{ name: string | null; email_kind: string | null; onboarded_at: unknown; free_consent_at: unknown; email: string }>(
    "SELECT name, email_kind, onboarded_at, free_consent_at, email FROM users WHERE id = $1",
    [v.id],
  );
  if (!r[0]) return null;
  return { name: r[0].name ?? "", kind: (r[0].email_kind as EmailKind) ?? "general", onboarded: !!r[0].onboarded_at, consentAt: r[0].free_consent_at ? new Date(r[0].free_consent_at as string).toISOString() : null, email: r[0].email };
}

export async function completeOnboarding(v: Viewer, name: string, kind: EmailKind) {
  const id = uid(v);
  const d = await db();
  await d.query("UPDATE users SET name = $2, email_kind = $3, onboarded_at = COALESCE(onboarded_at, now()) WHERE id = $1", [id, name, kind]);
  await d.query(
    `INSERT INTO settings (user_id, data) VALUES ($1, $2::jsonb) ON CONFLICT (user_id) DO NOTHING`,
    [id, JSON.stringify({ ...DEFAULT_SETTINGS, managerName: name, agencyName: "", signature: name })],
  );
}

export async function recordConsent(v: Viewer) {
  await (await db()).query("UPDATE users SET free_consent_at = now(), free_consent_version = $2 WHERE id = $1", [uid(v), CONSENT_VERSION]);
}

export async function getSettings(v: Viewer): Promise<Settings> {
  if (!isUser(v)) return DEFAULT_SETTINGS;
  const rows = await (await db()).query<{ data: Partial<Settings> }>("SELECT data FROM settings WHERE user_id = $1", [v.id]);
  return { ...DEFAULT_SETTINGS, ...(rows[0]?.data ?? {}) };
}
export async function saveSettings(v: Viewer, s: Settings) {
  await (await db()).query(
    `INSERT INTO settings (user_id, data) VALUES ($1, $2::jsonb) ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [uid(v), JSON.stringify(s)],
  );
}

/** The signed-in user stands in for the "creator" of their own emails (their name, no minimum rate). */
export function selfCreator(p: Profile): Creator {
  return { id: "me", name: p.name || "You", handle: "", niche: p.kind === "brand" ? "brand deals" : p.kind === "clients" ? "client work" : "general email", platforms: [], followers: 0, minRate: 0, email: p.email, bio: "", color: "#6D5EF6" };
}

/** The signed-in user's own results. Nothing else: no shared, seeded or sample rows are ever mixed in. The demo has none (its saved results come from code). */
/** Results saved before the brand cleanup may hold "Glow Skincare. We": clean the brand when reading, so the details panel is right too. */
/** Provider error text is kept with the saved result for troubleshooting, but a person only reads plain sentences. */
export function plainNote(n: string): string {
  if (n.startsWith("Fallback used:")) return "The main AI model was busy, so a backup model read this email.";
  if (n.startsWith("The AI call failed")) return "The AI could not be reached, so Hemi used its offline rules instead.";
  return n;
}
function tidy(a: Analysis): Analysis {
  if (a.notes) a.notes = a.notes.filter((n) => !n.includes("minimum rate ($0)")).map(plainNote);
  if (a.notes) a.notes = a.notes.filter((n) => !n.includes("minimum rate ($0)")).map((n) => (n.startsWith("Fallback used:") ? FALLBACK_NOTE : n));
  const b = a.deal?.brand;
  if (b?.value) {
    const c = cleanBrand(b.value);
    if (c !== b.value) a.deal.brand = c ? { value: c, quote: b.quote } : { value: null, quote: null };
  }
  return a;
}

export async function getAnalyses(v: Viewer): Promise<Record<string, Analysis>> {
  if (!isUser(v)) return {};
  const mine = await (await db()).query<{ email_id: string; data: string }>("SELECT email_id, data FROM user_analyses WHERE user_id = $1", [v.id]);
  return Object.fromEntries(mine.map((r) => [r.email_id, tidy(decryptJson<Analysis>(r.data))]));
}

export async function saveAnalysis(v: Viewer, a: Analysis) {
  await (await db()).query(
    `INSERT INTO user_analyses (user_id, email_id, data) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, email_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [uid(v), a.emailId, encryptJson(a)],
  );
}

export async function getDrafts(v: Viewer): Promise<Record<string, DraftState>> {
  if (!isUser(v)) return {};
  const rows = await (await db()).query<{ email_id: string; text: string; status: string; updated_at: string | Date }>(
    "SELECT email_id, text, status, updated_at FROM drafts WHERE user_id = $1",
    [v.id],
  );
  return Object.fromEntries(rows.map((r) => [r.email_id, { emailId: r.email_id, text: decrypt(r.text), status: r.status === "approved" ? "approved" : "draft", updatedAt: new Date(r.updated_at).toISOString() } as DraftState]));
}
export async function saveDraft(v: Viewer, d: DraftState) {
  await (await db()).query(
    `INSERT INTO drafts (user_id, email_id, text, status) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, email_id) DO UPDATE SET text = EXCLUDED.text, status = EXCLUDED.status, updated_at = now()`,
    [uid(v), d.emailId, encrypt(d.text), d.status],
  );
}
/** Returns false when this user has no such draft (the API answers 404). */
export async function deleteDraft(v: Viewer, emailId: string): Promise<boolean> {
  const r = await (await db()).query("DELETE FROM drafts WHERE user_id = $1 AND email_id = $2 RETURNING email_id", [uid(v), emailId]);
  return r.length > 0;
}

/** Every email in the user's own inbox (pasted, uploaded, or optional samples they chose to load). */
export async function getPasted(v: Viewer): Promise<Email[]> {
  if (!isUser(v)) return [];
  const rows = await (await db()).query<{ data: string }>("SELECT data FROM user_emails WHERE user_id = $1 ORDER BY created_at DESC", [v.id]);
  return rows.map((r) => ({ ...decryptJson<Email>(r.data), pasted: true }));
}

/** The optional "Load sample emails" button. Copies the 25 made-up emails (and their saved offline results) into the user's own inbox, flagged as samples. Never automatic. */
export async function loadSamples(v: Viewer, samples: Email[], saved: Analysis[]): Promise<number> {
  const d = await db();
  const me = uid(v);
  for (const e of samples) {
    const id = "s-" + e.id;
    await d.query("INSERT INTO user_emails (user_id, id, data) VALUES ($1, $2, $3) ON CONFLICT (user_id, id) DO NOTHING", [me, id, encryptJson({ ...e, id, pasted: true, sample: true })]);
  }
  for (const a of saved) {
    if (!samples.some((e) => e.id === a.emailId)) continue;
    const id = "s-" + a.emailId;
    await d.query("INSERT INTO user_analyses (user_id, email_id, data) VALUES ($1, $2, $3) ON CONFLICT (user_id, email_id) DO NOTHING", [me, id, encryptJson({ ...a, emailId: id })]);
  }
  return samples.length;
}
/** "Remove samples": deletes only the loaded samples with their results and drafts. The user's own emails are untouched. */
export async function removeSamples(v: Viewer): Promise<void> {
  const d = await db();
  const me = uid(v);
  await d.query("DELETE FROM user_emails WHERE user_id = $1 AND id LIKE 's-%'", [me]);
  await d.query("DELETE FROM user_analyses WHERE user_id = $1 AND email_id LIKE 's-%'", [me]);
  await d.query("DELETE FROM drafts WHERE user_id = $1 AND email_id LIKE 's-%'", [me]);
}
export async function getOwnEmail(v: Viewer, id: string): Promise<Email | null> {
  if (!isUser(v)) return null;
  const r = await (await db()).query<{ data: string }>("SELECT data FROM user_emails WHERE user_id = $1 AND id = $2", [v.id, id]);
  return r[0] ? { ...decryptJson<Email>(r[0].data), pasted: true } : null;
}
export async function savePasted(v: Viewer, e: Email) {
  await (await db()).query(
    `INSERT INTO user_emails (user_id, id, data) VALUES ($1, $2, $3) ON CONFLICT (user_id, id) DO UPDATE SET data = EXCLUDED.data`,
    [uid(v), e.id, encryptJson(e)],
  );
}
/** Deletes one of the user's emails with its result and draft. False when it is not theirs (the API answers 404). */
export async function deleteEmail(v: Viewer, id: string): Promise<boolean> {
  const d = await db();
  const uidv = uid(v);
  const r = await d.query("DELETE FROM user_emails WHERE user_id = $1 AND id = $2 RETURNING id", [uidv, id]);
  await d.query("DELETE FROM user_analyses WHERE user_id = $1 AND email_id = $2", [uidv, id]);
  await d.query("DELETE FROM drafts WHERE user_id = $1 AND email_id = $2", [uidv, id]);
  return r.length > 0;
}

/** "Delete all my emails": every email with its results and drafts. The account, settings and consent stay. Returns how many emails were removed. */
export async function deleteAllEmails(v: Viewer): Promise<number> {
  const d = await db();
  const me = uid(v);
  const gone = await d.query("DELETE FROM user_emails WHERE user_id = $1 RETURNING id", [me]);
  await d.query("DELETE FROM user_analyses WHERE user_id = $1", [me]);
  await d.query("DELETE FROM drafts WHERE user_id = $1", [me]);
  await d.query("DELETE FROM gmail_connections WHERE user_id = $1", [me]); // the Gmail token goes too (the route revokes it at Google first)
  return gone.length;
}

/** Everything stored for this user, decrypted, for the "Export my data" download. */
export async function exportUser(v: Viewer) {
  const profile = await getProfile(v);
  const d = await db();
  const emails = await getPasted(v);
  const analyses = await d.query<{ email_id: string; data: string }>("SELECT email_id, data FROM user_analyses WHERE user_id = $1", [uid(v)]);
  const gm = await d.query<{ google_email: string; status: string; last_synced_at: string | Date | null }>("SELECT google_email, status, last_synced_at FROM gmail_connections WHERE user_id = $1", [uid(v)]);
  return {
    exportedAt: new Date().toISOString(),
    account: { email: profile?.email, name: profile?.name, emailKind: profile?.kind, freeModeConsentAt: profile?.consentAt },
    settings: await getSettings(v),
    emails,
    results: analyses.map((r) => decryptJson<Analysis>(r.data)),
    drafts: Object.values(await getDrafts(v)),
    // Gmail-synced emails are in "emails" above (source: "gmail"). The token is never exported.
    gmail: gm[0] ? { connected: true, googleAccount: gm[0].google_email, status: gm[0].status, lastSyncedAt: gm[0].last_synced_at ? new Date(gm[0].last_synced_at).toISOString() : null } : { connected: false },
  };
}

/** Removes the user and, through ON DELETE CASCADE, all their data. Also their usage counters and sign-in tokens. */
export async function deleteAccount(v: Viewer) {
  const id = uid(v);
  const d = await db();
  const u = await d.query<{ email: string }>("SELECT email FROM users WHERE id = $1", [id]);
  await d.query("DELETE FROM usage_counters WHERE scope = 'user' AND key = $1", [id]);
  if (u[0]) await d.query("DELETE FROM login_tokens WHERE email = $1", [u[0].email]);
  await d.query("DELETE FROM users WHERE id = $1", [id]);
}

/** Housekeeping: expired sessions and tokens, old counters. Cheap; runs on about one write in twenty. */
export async function housekeeping() {
  if (Math.random() > 0.05) return;
  const d = await db();
  await d.query("DELETE FROM usage_counters WHERE day < current_date - 2");
  await d.query("DELETE FROM sessions WHERE expires_at < now()");
  await d.query("DELETE FROM login_tokens WHERE expires_at < now()");
}
