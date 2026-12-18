/**
 * "Connect Gmail (beta)": a READ-ONLY Gmail connection for any signed-in user, off unless GMAIL_CONNECT_ENABLED=true.
 *
 * What Hemi does and does not do:
 * - Only the scope gmail.readonly is requested, in a separate "Connect Gmail" step (never at normal sign-in).
 * - Only GET requests to three Gmail API paths are ever made: /profile, /messages(/id) and /history.
 *   The attachments endpoint is not on the list, so attachment content can not be fetched. Only file NAMES are kept.
 * - Nothing is sent, deleted, labelled or changed in Gmail.
 * - Synced mail is stored like pasted mail (encrypted per user, ids start with "g-"). It is NEVER sent to an AI here:
 *   this file has no AI code. The AI only runs when the user clicks "Analyse with AI" on one message.
 * - The refresh token is stored encrypted with ENCRYPTION_KEY and is never logged or returned to the browser.
 */
import { createHash, randomBytes } from "node:crypto";
import { decrypt, encrypt, encryptJson } from "./crypto";
import { db } from "./db";
import { checkClaims, decodeIdToken } from "./google";
import type { Email } from "./types";
import type { UserViewer } from "./viewer";

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
export const FIRST_IMPORT_MAX = 200;
export const LATER_SYNC_MAX = 100;
export const IMPORT_DAYS = 30;
export const BODY_CAP = 8000;
const API = "https://gmail.googleapis.com";
const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const REVOKE = "https://oauth2.googleapis.com/revoke";
/** The only Gmail paths Hemi calls. Note: no /attachments, no /modify, no /send, no /trash. */
const ALLOWED = /^\/gmail\/v1\/users\/me\/(profile|history|messages(\/[A-Za-z0-9_-]+)?)$/;

const env = (k: string) => (process.env[k] ?? "").trim();
const b64 = (b: Buffer) => b.toString("base64url");

/** The feature switch. Default OFF. Needs the Google sign-in client to exist too. */
export const gmailEnabled = () => env("GMAIL_CONNECT_ENABLED").toLowerCase() === "true" && !!(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));
export const gmailCap = () => {
  const n = Number.parseInt(env("GMAIL_USER_CAP"), 10);
  return Number.isFinite(n) && n >= 0 ? n : 100;
};
export const BETA_FULL_TEXT = "Gmail beta is full: paste or upload your emails instead";
export const RECONNECT_TEXT = "Hemi can no longer read your Gmail (the permission expired or was removed). Reconnect Gmail to continue.";
export const RATE_LIMITED_TEXT = "Gmail is limiting how fast Hemi can read your mail right now. Wait a minute and press Refresh.";
export const GMAIL_DOWN_TEXT = "Gmail did not answer properly just now. Your saved emails are safe. Try Refresh again in a minute.";

type FetchLike = typeof fetch;
let f: FetchLike = (...a) => fetch(...a);
/** Tests only: replace the network. */
export const setGmailConnectFetchForTests = (x: FetchLike | null) => (f = x ?? ((...a) => fetch(...a)));

export const redirectUri = (origin: string) => `${origin}/api/auth/google/callback`; // the same redirect URI Google sign-in already uses

// ---------------------------------------------------------------- OAuth (connect step)

export function newGmailTransaction(userId: string) {
  const verifier = b64(randomBytes(32));
  return { s: b64(randomBytes(16)), n: b64(randomBytes(16)), v: verifier, u: userId, challenge: b64(createHash("sha256").update(verifier).digest()) };
}

/** Incremental authorization: asks only for gmail.readonly on top of what was already granted, plus offline access for the refresh token. */
export function gmailAuthUrl(o: { origin: string; state: string; nonce: string; challenge: string; loginHint: string }) {
  const p = new URLSearchParams({
    client_id: env("GOOGLE_CLIENT_ID"),
    redirect_uri: redirectUri(o.origin),
    response_type: "code",
    scope: `openid email ${GMAIL_SCOPE}`,
    include_granted_scopes: "true",
    access_type: "offline",
    prompt: "consent",
    login_hint: o.loginHint,
    state: o.state,
    nonce: o.nonce,
    code_challenge: o.challenge,
    code_challenge_method: "S256",
  });
  return `${AUTH}?${p}`;
}

const full = async (userId: string): Promise<boolean> => {
  const d = await db();
  const me = await d.query<{ at: unknown }>("SELECT gmail_first_connected_at AS at FROM users WHERE id = $1", [userId]);
  if (me[0]?.at) return false; // already counted: never locked out of their own connection
  const n = await d.query<{ c: number }>("SELECT count(*)::int AS c FROM users WHERE gmail_first_connected_at IS NOT NULL");
  return (n[0]?.c ?? 0) >= gmailCap();
};

/** Counts this user toward the cap, once. False when the beta is full and they were not already counted. */
async function claimSlot(userId: string): Promise<boolean> {
  const d = await db();
  const me = await d.query<{ at: unknown }>("SELECT gmail_first_connected_at AS at FROM users WHERE id = $1", [userId]);
  if (me[0]?.at) return true;
  const r = await d.query(
    `UPDATE users SET gmail_first_connected_at = now()
     WHERE id = $1 AND gmail_first_connected_at IS NULL AND (SELECT count(*) FROM users WHERE gmail_first_connected_at IS NOT NULL) < $2
     RETURNING id`,
    [userId, gmailCap()],
  );
  return r.length > 0;
}

export type StartResult = { ok: true; url: string; cookie: string } | { ok: false; reason: "full" };
export async function startConnect(viewer: UserViewer, origin: string): Promise<StartResult> {
  if (await full(viewer.id)) return { ok: false, reason: "full" };
  const t = newGmailTransaction(viewer.id);
  return { ok: true, url: gmailAuthUrl({ origin, state: t.s, nonce: t.n, challenge: t.challenge, loginHint: viewer.email }), cookie: JSON.stringify({ s: t.s, n: t.n, v: t.v, u: t.u }) };
}

export type ConnectError = "denied" | "state" | "mismatch" | "scope" | "full" | "failed";
export type FinishResult = { ok: true } | { ok: false; error: ConnectError };

interface TokenResponse { access_token?: string; refresh_token?: string; id_token?: string; scope?: string }

async function exchange(code: string, verifier: string, origin: string): Promise<TokenResponse> {
  const res = await f(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), redirect_uri: redirectUri(origin), grant_type: "authorization_code", code_verifier: verifier }),
  });
  if (!res.ok) throw new Error(`token exchange failed (${res.status})`);
  return (await res.json()) as TokenResponse;
}

/**
 * The return trip from Google. Checks, in order: the state matches the cookie set when the user clicked Connect (CSRF),
 * the cookie belongs to the signed-in user, the ID token is valid, the Google account is the SAME one the user signed in with,
 * the gmail.readonly scope was really granted, and the beta cap. Only then is the refresh token stored (encrypted).
 */
export async function finishConnect(viewer: UserViewer, p: { origin: string; code: string | null; state: string | null; error: string | null; cookie: string | null }): Promise<FinishResult> {
  let tx: { s: string; n: string; v: string; u: string } | null = null;
  try {
    tx = p.cookie ? JSON.parse(p.cookie) : null;
  } catch {}
  if (!tx || !p.state || p.state !== tx.s || tx.u !== viewer.id) return { ok: false, error: "state" };
  if (p.error) return { ok: false, error: "denied" };
  if (!p.code) return { ok: false, error: "failed" };
  let tok: TokenResponse;
  try {
    tok = await exchange(p.code, tx.v, p.origin);
  } catch {
    return { ok: false, error: "failed" };
  }
  const undo = async () => revokeToken(tok.refresh_token ?? tok.access_token);
  let who: { sub: string; email: string };
  try {
    if (!tok.id_token) throw new Error("no id_token");
    who = checkClaims(decodeIdToken(tok.id_token), env("GOOGLE_CLIENT_ID"), tx.n);
  } catch {
    await undo();
    return { ok: false, error: "failed" };
  }
  const d = await db();
  const u = await d.query<{ google_sub: string | null }>("SELECT google_sub FROM users WHERE id = $1", [viewer.id]);
  if (who.email !== viewer.email.toLowerCase() || (u[0]?.google_sub && u[0].google_sub !== who.sub)) {
    await undo(); // connected the wrong Google account: take the permission straight back, store nothing
    return { ok: false, error: "mismatch" };
  }
  if (!tok.refresh_token || !(tok.scope ?? "").split(" ").includes(GMAIL_SCOPE)) {
    await undo();
    return { ok: false, error: "scope" };
  }
  if (!(await claimSlot(viewer.id))) {
    await undo();
    return { ok: false, error: "full" };
  }
  await d.query(
    `INSERT INTO gmail_connections (user_id, google_email, refresh_token, history_id, last_synced_at, status) VALUES ($1, $2, $3, NULL, NULL, 'ok')
     ON CONFLICT (user_id) DO UPDATE SET google_email = EXCLUDED.google_email, refresh_token = EXCLUDED.refresh_token, history_id = NULL, last_synced_at = NULL, status = 'ok'`,
    [viewer.id, who.email, encrypt(tok.refresh_token)],
  );
  return { ok: true };
}

/** Takes the permission back at Google. Best effort: a failure here never blocks deleting the user's data. */
export async function revokeToken(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    const res = await f(REVOKE, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }) });
    return res.ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- Status, disconnect

export interface GmailStatus {
  enabled: boolean;
  connected: boolean;
  needsReconnect: boolean;
  full: boolean;
  googleEmail: string | null;
  lastSyncedAt: string | null;
}

export async function getGmailStatus(viewer: { kind: string; id: string }): Promise<GmailStatus> {
  const off: GmailStatus = { enabled: false, connected: false, needsReconnect: false, full: false, googleEmail: null, lastSyncedAt: null };
  if (!gmailEnabled() || viewer.kind !== "user") return off;
  const r = await (await db()).query<{ google_email: string; status: string; last_synced_at: string | Date | null }>("SELECT google_email, status, last_synced_at FROM gmail_connections WHERE user_id = $1", [viewer.id]);
  const c = r[0];
  return {
    enabled: true,
    connected: !!c,
    needsReconnect: c?.status === "needs_reconnect",
    full: c ? false : await full(viewer.id),
    googleEmail: c?.google_email ?? null,
    lastSyncedAt: c?.last_synced_at ? new Date(c.last_synced_at).toISOString() : null,
  };
}

/** Revokes the user's token at Google (if there is one). Does not touch the database. */
export async function revokeStored(userId: string): Promise<boolean> {
  const r = await (await db()).query<{ refresh_token: string }>("SELECT refresh_token FROM gmail_connections WHERE user_id = $1", [userId]);
  if (!r[0]) return false;
  try {
    return await revokeToken(decrypt(r[0].refresh_token));
  } catch {
    return false;
  }
}

/** Deletes every Gmail-synced email, with its results and drafts, for this user only. Pasted and uploaded emails stay. */
export async function deleteSyncedEmails(userId: string): Promise<number> {
  const d = await db();
  const gone = await d.query("DELETE FROM user_emails WHERE user_id = $1 AND id LIKE 'g-%' RETURNING id", [userId]);
  await d.query("DELETE FROM user_analyses WHERE user_id = $1 AND email_id LIKE 'g-%'", [userId]);
  await d.query("DELETE FROM drafts WHERE user_id = $1 AND email_id LIKE 'g-%'", [userId]);
  return gone.length;
}

/** Disconnect Gmail: revoke at Google, forget the token, delete all Gmail-synced data. */
export async function disconnectGmail(userId: string): Promise<{ revoked: boolean; deleted: number }> {
  const revoked = await revokeStored(userId);
  const deleted = await deleteSyncedEmails(userId);
  await (await db()).query("DELETE FROM gmail_connections WHERE user_id = $1", [userId]);
  return { revoked, deleted };
}

// ---------------------------------------------------------------- Gmail API (GET only, three paths)

export class GmailApiError extends Error {
  constructor(public status: number, public reason = "") {
    super(`Gmail error (${status})`);
  }
}
export class GmailAuthError extends Error {}

const isRate = (e: GmailApiError) => e.status === 429 || (e.status === 403 && /rate|quota/i.test(e.reason));

async function accessToken(refresh: string): Promise<string> {
  const res = await f(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), refresh_token: refresh, grant_type: "refresh_token" }),
  });
  if (res.status === 400 || res.status === 401) throw new GmailAuthError("The Gmail permission expired or was removed.");
  if (!res.ok) throw new GmailApiError(res.status);
  const j = (await res.json()) as { access_token?: string };
  if (!j.access_token) throw new GmailAuthError("no access token");
  return j.access_token;
}

async function gmailGet<T>(token: string, path: string, query: Record<string, string> = {}): Promise<T> {
  if (!ALLOWED.test(path)) throw new Error("Blocked: Hemi only reads the profile, history and messages.");
  const q = new URLSearchParams(query);
  const res = await f(`${API}${path}${q.size ? "?" + q : ""}`, { method: "GET", headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new GmailAuthError("Gmail rejected the access token.");
  if (!res.ok) {
    let reason = "";
    try {
      const j = (await res.json()) as { error?: { errors?: { reason?: string }[]; status?: string } };
      reason = j.error?.errors?.[0]?.reason ?? j.error?.status ?? "";
    } catch {}
    throw new GmailApiError(res.status, reason);
  }
  return (await res.json()) as T;
}

// ---------------------------------------------------------------- Message -> Email

interface Part { mimeType?: string; filename?: string; body?: { data?: string; attachmentId?: string }; parts?: Part[] }
export interface GmailMessage { id: string; labelIds?: string[]; internalDate?: string; payload?: Part & { headers?: { name: string; value: string }[] } }

const dec = (s?: string) => (s ? Buffer.from(s, "base64url").toString("utf8") : "");
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", copy: "©" };

/** HTML to plain text. Scripts, styles and tags are dropped; link targets are not kept (only the visible words). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(head|style|script|title)[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/table)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(Math.min(0x10ffff, Number.parseInt(h, 16))))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n))))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function plain(p: Part | undefined): string {
  if (!p || p.filename) return "";
  if (p.mimeType === "text/plain" && p.body?.data) return dec(p.body.data);
  for (const c of p.parts ?? []) {
    const t = plain(c);
    if (t) return t;
  }
  return "";
}
function html(p: Part | undefined): string {
  if (!p || p.filename) return "";
  if (p.mimeType === "text/html" && p.body?.data) return dec(p.body.data);
  for (const c of p.parts ?? []) {
    const t = html(c);
    if (t) return t;
  }
  return "";
}
const names = (p: Part | undefined): string[] => (p ? [...(p.filename ? [p.filename] : []), ...(p.parts ?? []).flatMap(names)] : []);

/** Decodes "=?UTF-8?B?...?=" and "=?UTF-8?Q?...?=" header words. */
export function decodeWords(s: string): string {
  return s.replace(/=\?([\w-]+)\?([bq])\?([^?]*)\?=/gi, (_, cs: string, enc: string, txt: string) => {
    try {
      const bytes = enc.toLowerCase() === "b" ? Buffer.from(txt, "base64") : Buffer.from(txt.replace(/_/g, " ").replace(/=([0-9a-f]{2})/gi, (_m, h) => String.fromCharCode(Number.parseInt(h, 16))), "latin1");
      return new TextDecoder(/utf-?8/i.test(cs) ? "utf-8" : "windows-1252").decode(bytes);
    } catch {
      return txt;
    }
  });
}

/** Gmail system labels only (custom label ids are not names, so they are not kept). */
const SYSTEM = ["INBOX", "SPAM", "STARRED", "IMPORTANT", "UNREAD", "CATEGORY_PERSONAL", "CATEGORY_PROMOTIONS", "CATEGORY_UPDATES", "CATEGORY_SOCIAL", "CATEGORY_FORUMS"];
export function categorize(labelIds: string[]): NonNullable<Email["gmail"]> {
  const l = new Set(labelIds);
  const category = l.has("SPAM") ? "spam" : l.has("CATEGORY_PROMOTIONS") ? "promotions" : l.has("CATEGORY_UPDATES") ? "updates" : l.has("CATEGORY_SOCIAL") ? "social" : l.has("CATEGORY_FORUMS") ? "forums" : l.has("INBOX") || l.has("CATEGORY_PERSONAL") ? "primary" : "other";
  return { labels: labelIds.filter((x) => SYSTEM.includes(x)), category };
}

/** Which messages Hemi keeps: not Trash, not drafts, not mail you only sent. Spam and every category are kept. */
export const wanted = (labelIds: string[] = []) => !labelIds.includes("TRASH") && !labelIds.includes("DRAFT") && !(labelIds.includes("SENT") && !labelIds.includes("INBOX"));

export function messageToEmail(m: GmailMessage): Email {
  const h = (n: string) => decodeWords(m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? "");
  const from = h("from");
  const parsed = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  const address = (parsed?.[2] ?? from).trim().toLowerCase();
  const text = plain(m.payload) || htmlToText(html(m.payload));
  return {
    id: `g-${m.id}`,
    creatorId: "me",
    from: { name: (parsed?.[1] || address).trim() || "Unknown", address },
    replyTo: h("reply-to").match(/<([^>]+)>/)?.[1]?.trim() ?? (h("reply-to").trim() || null),
    subject: h("subject").trim() || "(no subject)",
    receivedAt: new Date(Number(m.internalDate) || Date.now()).toISOString(),
    pasted: true,
    source: "gmail",
    gmail: categorize(m.labelIds ?? []),
    attachments: names(m.payload).slice(0, 10), // names only: attachment content is never requested
    body: text.replace(/\0/g, "").slice(0, BODY_CAP),
  };
}

// ---------------------------------------------------------------- Sync

export type SyncResult =
  | { ok: true; mode: "first" | "incremental" | "fallback"; added: number; checked: number; lastSyncedAt: string; more: boolean }
  | { ok: false; status: number; error: string; reconnect?: boolean };

const sinceQuery = `newer_than:${IMPORT_DAYS}d -in:trash -in:sent -in:drafts`;

async function listRecent(token: string, max: number): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < 6 && ids.length < max; i++) {
    const q: Record<string, string> = { q: sinceQuery, includeSpamTrash: "true", maxResults: String(Math.min(100, max - ids.length)) };
    if (pageToken) q.pageToken = pageToken;
    const r = await gmailGet<{ messages?: { id: string }[]; nextPageToken?: string }>(token, "/gmail/v1/users/me/messages", q);
    for (const m of r.messages ?? []) if (!ids.includes(m.id)) ids.push(m.id);
    pageToken = r.nextPageToken;
    if (!pageToken) break;
  }
  return ids.slice(0, max);
}

/** New message ids since a history id. "expired" when Gmail no longer has that point (too old or invalid). */
async function listSince(token: string, startHistoryId: string, max: number): Promise<{ ids: string[]; historyId: string; more: boolean } | "expired"> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  let latest = startHistoryId;
  for (let page = 0; page < 20; page++) {
    const q: Record<string, string> = { startHistoryId, historyTypes: "messageAdded", maxResults: "100" };
    if (pageToken) q.pageToken = pageToken;
    let r: { history?: { id: string; messagesAdded?: { message: { id: string; labelIds?: string[] } }[] }[]; nextPageToken?: string; historyId?: string };
    try {
      r = await gmailGet(token, "/gmail/v1/users/me/history", q);
    } catch (e) {
      if (e instanceof GmailApiError && (e.status === 404 || e.status === 400)) return "expired";
      throw e;
    }
    for (const rec of r.history ?? []) {
      for (const a of rec.messagesAdded ?? []) if (wanted(a.message.labelIds) && !ids.includes(a.message.id)) ids.push(a.message.id);
      latest = rec.id;
      if (ids.length >= max) return { ids: ids.slice(0, max), historyId: latest, more: true }; // resume from this record next time
    }
    if (r.historyId) latest = r.historyId;
    pageToken = r.nextPageToken;
    if (!pageToken) break;
  }
  return { ids, historyId: latest, more: false };
}

async function existing(userId: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const r = await (await db()).query<{ id: string }>("SELECT id FROM user_emails WHERE user_id = $1 AND id = ANY($2)", [userId, ids.map((i) => `g-${i}`)]);
  return new Set(r.map((x) => x.id.slice(2)));
}

async function fetchAndStore(token: string, userId: string, ids: string[]): Promise<number> {
  const d = await db();
  let stored = 0;
  for (let i = 0; i < ids.length; i += 8) {
    const batch = await Promise.all(ids.slice(i, i + 8).map((id) => gmailGet<GmailMessage>(token, `/gmail/v1/users/me/messages/${id}`, { format: "full" })));
    await Promise.all(
      batch.filter((m) => wanted(m.labelIds)).map(async (m) => {
        const e = messageToEmail(m);
        // DO NOTHING: an email the user already has (or deleted and re-synced) is never overwritten, and its results stay.
        const r = await d.query("INSERT INTO user_emails (user_id, id, data) VALUES ($1, $2, $3) ON CONFLICT (user_id, id) DO NOTHING RETURNING id", [userId, e.id, encryptJson(e)]);
        stored += r.length;
      }),
    );
  }
  return stored;
}

/**
 * Reads new mail into this user's inbox and runs nothing else. First import: the last 30 days, at most 200 messages.
 * Later syncs: only what is new since the stored Gmail history id, at most 100 messages; if Gmail no longer knows that
 * history id, it falls back to re-reading the last 30 days. Spam and every category are included; Trash is not.
 */
export async function syncGmail(viewer: UserViewer): Promise<SyncResult> {
  const d = await db();
  const c = (await d.query<{ refresh_token: string; history_id: string | null; status: string }>("SELECT refresh_token, history_id, status FROM gmail_connections WHERE user_id = $1", [viewer.id]))[0];
  if (!c) return { ok: false, status: 409, error: "Gmail is not connected." };
  const reconnect = async (): Promise<SyncResult> => {
    await d.query("UPDATE gmail_connections SET status = 'needs_reconnect' WHERE user_id = $1", [viewer.id]);
    return { ok: false, status: 409, error: RECONNECT_TEXT, reconnect: true };
  };
  try {
    const token = await accessToken(decrypt(c.refresh_token));
    let mode: "first" | "incremental" | "fallback" = c.history_id ? "incremental" : "first";
    let ids: string[] = [];
    let newHistory: string | null = null;
    let more = false;
    if (c.history_id) {
      const r = await listSince(token, c.history_id, LATER_SYNC_MAX);
      if (r === "expired") mode = "fallback";
      else {
        ids = r.ids;
        newHistory = r.historyId;
        more = r.more;
      }
    }
    if (mode !== "incremental") {
      newHistory = (await gmailGet<{ historyId?: string }>(token, "/gmail/v1/users/me/profile")).historyId ?? null; // read BEFORE listing so nothing slips between
      ids = await listRecent(token, FIRST_IMPORT_MAX);
    }
    const have = await existing(viewer.id, ids);
    const fresh = ids.filter((i) => !have.has(i));
    const added = await fetchAndStore(token, viewer.id, fresh);
    await d.query("UPDATE gmail_connections SET history_id = COALESCE($2, history_id), last_synced_at = now(), status = 'ok' WHERE user_id = $1", [viewer.id, newHistory]);
    return { ok: true, mode, added, checked: ids.length, lastSyncedAt: new Date().toISOString(), more };
  } catch (e) {
    if (e instanceof GmailAuthError) return reconnect();
    if (e instanceof GmailApiError) return isRate(e) ? { ok: false, status: 429, error: RATE_LIMITED_TEXT } : { ok: false, status: 503, error: GMAIL_DOWN_TEXT };
    return { ok: false, status: 503, error: GMAIL_DOWN_TEXT };
  }
}
