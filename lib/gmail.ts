/**
 * OWNER MODE: a read-only Gmail connection for the app owner only. OFF unless OWNER_GMAIL_ENABLED=true.
 * - Only GET requests to the Gmail API are ever made (plus the OAuth token refresh).
 * - Only messages that carry the label "Hemi test" can be listed or read. Everything else is refused.
 * - Nothing is written back to Gmail and nothing from a message is stored by Hemi.
 * Note: Google has no "one label" scope. gmail.readonly can technically read the whole mailbox, so the label limit
 * is enforced here in code, and the refresh token must be kept private (it is only read from the environment).
 */
import type { Email } from "./types";
import type { Viewer } from "./viewer";

const env = (k: string) => (process.env[k] ?? "").trim();
export const LABEL_NAME = "Hemi test";
const API = "https://gmail.googleapis.com";
const ALLOWED = /^\/gmail\/v1\/users\/me\/(labels|messages)(\/[A-Za-z0-9_-]+)?$/;

export const ownerModeEnabled = () => env("OWNER_GMAIL_ENABLED") === "true" && ["OWNER_EMAIL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"].every((k) => env(k));
/** Owner mode is for exactly one signed-in account: OWNER_EMAIL. Nobody else, even if the flag is on. */
export const isOwner = (v: Viewer | null | undefined) => !!v && v.kind === "user" && ownerModeEnabled() && v.email?.toLowerCase() === env("OWNER_EMAIL").toLowerCase();

type FetchLike = typeof fetch;
let f: FetchLike = (...a) => fetch(...a);
export const setGmailFetchForTests = (x: FetchLike | null) => (f = x ?? ((...a) => fetch(...a)));

async function accessToken(): Promise<string> {
  const res = await f("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), refresh_token: env("GMAIL_REFRESH_TOKEN"), grant_type: "refresh_token" }),
  });
  if (!res.ok) throw new Error(res.status === 400 || res.status === 401 ? "Gmail access expired. Google refresh tokens for apps in Testing status last 7 days: run `npm run gmail:auth` again." : `Gmail token error (${res.status})`);
  return ((await res.json()) as { access_token: string }).access_token;
}

/** The only door to Gmail: GET, allowed paths only. */
async function gmailGet<T>(token: string, path: string, query: Record<string, string | string[]> = {}): Promise<T> {
  if (!ALLOWED.test(path)) throw new Error("Blocked: Hemi only reads labels and messages.");
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) for (const x of Array.isArray(v) ? v : [v]) q.append(k, x);
  const res = await f(`${API}${path}${q.size ? "?" + q : ""}`, { method: "GET", headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Gmail error (${res.status})`);
  return (await res.json()) as T;
}

async function labelId(token: string): Promise<string> {
  const r = await gmailGet<{ labels?: { id: string; name: string }[] }>(token, "/gmail/v1/users/me/labels");
  const l = r.labels?.find((x) => x.name === LABEL_NAME);
  if (!l) throw new Error(`There is no Gmail label called “${LABEL_NAME}”. Create it and put a few made-up test emails under it.`);
  return l.id;
}

interface Part { mimeType?: string; filename?: string; body?: { data?: string }; parts?: Part[] }
interface Msg { id: string; labelIds?: string[]; internalDate?: string; payload?: Part & { headers?: { name: string; value: string }[] } }

const dec = (s?: string) => (s ? Buffer.from(s, "base64url").toString("utf8") : "");
function textOf(p: Part | undefined): string {
  if (!p) return "";
  if (p.mimeType === "text/plain" && p.body?.data) return dec(p.body.data);
  for (const c of p.parts ?? []) {
    const t = textOf(c);
    if (t) return t;
  }
  if (p.mimeType === "text/html" && p.body?.data) return dec(p.body.data).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return "";
}
const files = (p: Part | undefined): string[] => (p ? [...(p.filename ? [p.filename] : []), ...(p.parts ?? []).flatMap(files)] : []);

export function toEmail(m: Msg, creatorId: string): Email {
  const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? "";
  const from = h("from").match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return {
    id: `g-${m.id}`,
    creatorId,
    from: { name: (from?.[1] || h("from")).trim() || "Unknown", address: (from?.[2] || h("from")).trim() },
    replyTo: h("reply-to") || null,
    subject: h("subject") || "(no subject)",
    receivedAt: new Date(Number(m.internalDate) || Date.now()).toISOString(),
    attachments: files(m.payload).slice(0, 10),
    body: textOf(m.payload).slice(0, 8000),
  };
}

export async function listLabeled(max = 15): Promise<{ id: string; from: string; subject: string }[]> {
  const t = await accessToken();
  const lid = await labelId(t);
  const list = await gmailGet<{ messages?: { id: string }[] }>(t, "/gmail/v1/users/me/messages", { "labelIds": [lid], maxResults: String(max) });
  const out = [];
  for (const { id } of list.messages ?? []) {
    const m = await gmailGet<Msg>(t, `/gmail/v1/users/me/messages/${id}`, { format: "full" });
    const e = toEmail(m, "maya");
    out.push({ id, from: `${e.from.name} <${e.from.address}>`, subject: e.subject });
  }
  return out;
}

/** Returns the message only if it carries the "Hemi test" label. */
export async function getLabeled(id: string, creatorId: string): Promise<Email | null> {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return null;
  const t = await accessToken();
  const lid = await labelId(t);
  const m = await gmailGet<Msg>(t, `/gmail/v1/users/me/messages/${id}`, { format: "full" });
  return m.labelIds?.includes(lid) ? toEmail(m, creatorId) : null;
}
