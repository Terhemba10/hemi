import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state = { cookie: "" as string, demo: false };
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (n === "hemi_session" && state.cookie ? { value: state.cookie } : n === "hemi_demo" && state.demo ? { value: "1" } : undefined) }),
  headers: async () => new Headers(),
}));
const live = vi.fn();
vi.mock("@/lib/pipeline", async (orig) => ({ ...(await orig<typeof import("@/lib/pipeline")>()), analyzeLive: (...a: unknown[]) => live(...a), hasApiKey: () => true }));

import { POST as deleteAccountRoute } from "@/app/api/account/delete/route";
import { GET as exportRoute } from "@/app/api/account/export/route";
import { POST as analyze } from "@/app/api/analyze/route";
import { GET as authCallback } from "@/app/api/auth/google/callback/route";
import { DELETE as wipeAll } from "@/app/api/emails/route";
import { DELETE as delEmail, GET as getEmail } from "@/app/api/emails/[id]/route";
import { POST as disconnectRoute } from "@/app/api/gmail/disconnect/route";
import { POST as startRoute } from "@/app/api/gmail/start/route";
import { POST as syncRoute } from "@/app/api/gmail/sync/route";
import { createSession, upsertUser } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { getEmails, getRows } from "@/lib/data";
import { db, resetDbForTests } from "@/lib/db";
import {
  FIRST_IMPORT_MAX,
  LATER_SYNC_MAX,
  RECONNECT_TEXT,
  categorize,
  decodeWords,
  disconnectGmail,
  finishConnect,
  getGmailStatus,
  gmailCap,
  gmailEnabled,
  htmlToText,
  messageToEmail,
  setGmailConnectFetchForTests,
  startConnect,
  syncGmail,
} from "@/lib/gmail-connect";
import { getOwnEmail, getPasted, saveAnalysis, saveDraft, savePasted } from "@/lib/store";
import type { Analysis } from "@/lib/types";

const saved = { ...process.env };
const ORIGIN = "http://localhost:3000";
const TOKEN_SECRET = "rt-SECRET-refresh-token-0001";
let ipn = 0;
const req = (method: string, path: string, body?: unknown) =>
  new Request(`${ORIGIN}${path}`, { method, headers: { host: "localhost:3000", origin: ORIGIN, "content-type": "application/json", "x-forwarded-for": `203.0.113.${(ipn++ % 250) + 1}` }, body: body === undefined ? undefined : JSON.stringify(body) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

// ------------------------------------------------------------ a fake Google + Gmail
interface FakeMsg { id: string; labels: string[]; from: string; subject: string; text?: string; html?: string; date: number; replyTo?: string; attachments?: string[] }
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const SCOPE_OK = "openid email https://www.googleapis.com/auth/gmail.readonly";
const gm = {
  msgs: [] as FakeMsg[], history: [] as { id: string; ids: string[]; labels?: string[] }[], historyId: 1000, historyExpired: false,
  refreshOk: true, rateLimit: false, leakTrash: false, calls: [] as { method: string; url: string }[], revoked: [] as string[],
  idEmail: "", idSub: "sub-1", nonce: "", scope: SCOPE_OK,
};
const resetGm = () => Object.assign(gm, { msgs: [], history: [], historyId: 1000, historyExpired: false, refreshOk: true, rateLimit: false, leakTrash: false, calls: [], revoked: [], idEmail: "", idSub: "sub-1", nonce: "", scope: SCOPE_OK });
const idToken = (c: object) => ["e30", Buffer.from(JSON.stringify(c)).toString("base64url"), "sig"].join(".");
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const fullMsg = (m: FakeMsg) => ({
  id: m.id,
  labelIds: m.labels,
  internalDate: String(m.date),
  payload: {
    mimeType: "multipart/mixed",
    headers: [{ name: "From", value: m.from }, { name: "Subject", value: m.subject }, ...(m.replyTo ? [{ name: "Reply-To", value: m.replyTo }] : [])],
    parts: [
      { mimeType: "multipart/alternative", parts: [...(m.text !== undefined ? [{ mimeType: "text/plain", body: { data: b64(m.text) } }] : []), ...(m.html !== undefined ? [{ mimeType: "text/html", body: { data: b64(m.html) } }] : [])] },
      ...(m.attachments ?? []).map((n) => ({ mimeType: "application/pdf", filename: n, body: { attachmentId: `ATT-${n}`, size: 999 } })),
    ],
  },
});
const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = init?.method ?? "GET";
  gm.calls.push({ method, url });
  const u = new URL(url);
  if (u.host === "oauth2.googleapis.com" && u.pathname === "/token") {
    const body = new URLSearchParams(String(init?.body));
    if (body.get("grant_type") === "refresh_token") return gm.refreshOk ? json({ access_token: "AT-fake" }) : json({ error: "invalid_grant" }, 400);
    return json({ access_token: "AT-fake", refresh_token: TOKEN_SECRET, scope: gm.scope, id_token: idToken({ iss: "https://accounts.google.com", aud: "cid.apps.googleusercontent.com", exp: Math.floor(Date.now() / 1000) + 600, nonce: gm.nonce, sub: gm.idSub, email: gm.idEmail, email_verified: true }) });
  }
  if (u.host === "oauth2.googleapis.com" && u.pathname === "/revoke") {
    gm.revoked.push(new URLSearchParams(String(init?.body)).get("token") ?? "");
    return json({});
  }
  if (u.host !== "gmail.googleapis.com") throw new Error(`Unexpected network call: ${u.host}`);
  if (method !== "GET") throw new Error("Gmail must only be called with GET");
  const p = u.pathname;
  if (p.endsWith("/profile")) return json({ historyId: String(gm.historyId) });
  if (p.endsWith("/history")) {
    if (gm.historyExpired) return json({ error: { code: 404, status: "NOT_FOUND" } }, 404);
    const start = Number(u.searchParams.get("startHistoryId"));
    const rest = gm.history.filter((h) => Number(h.id) > start);
    const at = Number(u.searchParams.get("pageToken") ?? 0);
    const page = rest.slice(at, at + 100);
    return json({ history: page.map((h) => ({ id: h.id, messagesAdded: h.ids.map((id) => ({ message: { id, labelIds: h.labels ?? ["INBOX"] } })) })), nextPageToken: at + 100 < rest.length ? String(at + 100) : undefined, historyId: String(gm.historyId) });
  }
  if (p.endsWith("/messages")) {
    if (gm.rateLimit) return json({ error: { errors: [{ reason: "rateLimitExceeded" }] } }, 429);
    const q = u.searchParams.get("q") ?? "";
    const spam = u.searchParams.get("includeSpamTrash") === "true";
    const hit = gm.msgs.filter((m) => (gm.leakTrash || !m.labels.includes("TRASH")) && !m.labels.includes("DRAFT") && !(m.labels.includes("SENT") && !m.labels.includes("INBOX")) && (spam || !m.labels.includes("SPAM")));
    if (!q.includes("-in:trash")) throw new Error("the list query must exclude Trash");
    hit.sort((a, b) => b.date - a.date);
    const at = Number(u.searchParams.get("pageToken") ?? 0);
    const n = Number(u.searchParams.get("maxResults") ?? 100);
    return json({ messages: hit.slice(at, at + n).map((m) => ({ id: m.id })), nextPageToken: at + n < hit.length ? String(at + n) : undefined });
  }
  const one = p.match(/\/messages\/([A-Za-z0-9_-]+)$/);
  if (one) {
    if (gm.rateLimit) return json({ error: { errors: [{ reason: "rateLimitExceeded" }] } }, 403);
    const m = gm.msgs.find((x) => x.id === one[1]);
    return m ? json(fullMsg(m)) : json({ error: {} }, 404);
  }
  throw new Error(`Blocked path: ${p}`);
}) as typeof fetch;

const msg = (id: string, o: Partial<FakeMsg> = {}): FakeMsg => ({ id, labels: ["INBOX", "CATEGORY_PERSONAL"], from: "Maya <maya@glowskincare.example>", subject: `Collab ${id}`, text: "Hi, one reel for $500 please.", date: 1_760_000_000_000 + Number(id.replace(/\D/g, "") || 0) * 1000, ...o });
const many = (n: number, prefix = "m") => Array.from({ length: n }, (_, i) => msg(`${prefix}${i + 1}`));

async function signUp(email: string, opts: { consent?: boolean } = {}) {
  const u = await upsertUser(email, undefined);
  const token = await createSession(u.id);
  const d = await db();
  await d.query("UPDATE users SET name='N', email_kind='brand', onboarded_at=now() WHERE id=$1", [u.id]);
  if (opts.consent) await d.query("UPDATE users SET free_consent_at=now() WHERE id=$1", [u.id]);
  return { id: u.id, token, email };
}
type U = Awaited<ReturnType<typeof signUp>>;
const view = (u: U) => ({ kind: "user" as const, id: u.id, email: u.email });
const as = (u: U | null) => {
  state.cookie = u?.token ?? "";
  state.demo = false;
};

async function connect(u: U, o: { email?: string } = {}) {
  const s = await startConnect(view(u), ORIGIN);
  if (!s.ok) return s;
  const tx = JSON.parse(s.cookie);
  gm.idEmail = o.email ?? u.email;
  gm.nonce = tx.n;
  return finishConnect(view(u), { origin: ORIGIN, code: "auth-code", state: tx.s, error: null, cookie: s.cookie });
}
const connRow = async (u: U) => (await (await db()).query<{ refresh_token: string; history_id: string | null; status: string }>("SELECT refresh_token, history_id, status FROM gmail_connections WHERE user_id=$1", [u.id]))[0];
const gmailIds = async (u: U) => (await getPasted(view(u))).filter((e) => e.source === "gmail");
const fakeLive = (emailId: string): Analysis => ({ emailId, label: "Real deal", confidence: 90, reason: "ok", signs: [], deal: {} as Analysis["deal"], draft: "Hi", source: "live", provider: "gemini", model: "m", analyzedAt: new Date().toISOString(), notes: [] });
const started = async (u: U) => (await startConnect(view(u), ORIGIN)) as { ok: true; url: string; cookie: string };

beforeAll(() => {
  delete process.env.DATABASE_URL;
  resetDbForTests();
});
beforeEach(async () => {
  await (await db()).query("UPDATE users SET gmail_first_connected_at = NULL"); // each test starts with an empty beta count
  resetGm();
  setGmailConnectFetchForTests(fakeFetch);
  Object.assign(process.env, { GMAIL_CONNECT_ENABLED: "true", GOOGLE_CLIENT_ID: "cid.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "csecret", GEMINI_PLAN: "free" });
  delete process.env.GMAIL_USER_CAP;
  live.mockReset();
  live.mockImplementation(async (e: { id: string }) => fakeLive(e.id));
});
afterEach(() => {
  process.env = { ...saved };
  delete process.env.DATABASE_URL;
  as(null);
  setGmailConnectFetchForTests(null);
});
afterAll(() => resetDbForTests());

describe("1. the feature flag", () => {
  it("is OFF by default and for anything but 'true'", () => {
    delete process.env.GMAIL_CONNECT_ENABLED;
    expect(gmailEnabled()).toBe(false);
    for (const v of ["", "false", "0", "yes"]) {
      process.env.GMAIL_CONNECT_ENABLED = v;
      expect(gmailEnabled(), v).toBe(false);
    }
    process.env.GMAIL_CONNECT_ENABLED = "true";
    expect(gmailEnabled()).toBe(true);
  });
  it("needs the Google client too", () => {
    delete process.env.GOOGLE_CLIENT_SECRET;
    expect(gmailEnabled()).toBe(false);
  });
  it("when off, status says disabled and every Gmail route answers 404 without calling anyone", async () => {
    const A = await signUp("flag-a@x.example");
    process.env.GMAIL_CONNECT_ENABLED = "false";
    as(A);
    expect((await getGmailStatus(view(A))).enabled).toBe(false);
    expect((await startRoute(req("POST", "/api/gmail/start"))).status).toBe(404);
    expect((await syncRoute(req("POST", "/api/gmail/sync"))).status).toBe(404);
    expect((await disconnectRoute(req("POST", "/api/gmail/disconnect"))).status).toBe(404);
    expect(gm.calls).toEqual([]);
  });
  it("the cap defaults to 100 and reads GMAIL_USER_CAP", () => {
    expect(gmailCap()).toBe(100);
    process.env.GMAIL_USER_CAP = "7";
    expect(gmailCap()).toBe(7);
    process.env.GMAIL_USER_CAP = "junk";
    expect(gmailCap()).toBe(100);
  });
});

describe("2. the beta cap counts distinct users who ever connected", () => {
  it("lets in users up to the cap, counts a user once, and tells the next one the beta is full", async () => {
    process.env.GMAIL_USER_CAP = "2";
    const [A, B, C] = [await signUp("cap-a@x.example"), await signUp("cap-b@x.example"), await signUp("cap-c@x.example")];
    expect((await connect(A)).ok).toBe(true);
    expect((await connect(A)).ok).toBe(true); // reconnecting is the same user: still one
    const n = async () => (await (await db()).query<{ c: number }>("SELECT count(*)::int c FROM users WHERE gmail_first_connected_at IS NOT NULL"))[0].c;
    expect(await n()).toBe(1);
    expect((await connect(B)).ok).toBe(true);
    expect(await n()).toBe(2);
    expect(await startConnect(view(C), ORIGIN)).toEqual({ ok: false, reason: "full" });
    expect((await getGmailStatus(view(C))).full).toBe(true);
    expect((await getGmailStatus(view(A))).full).toBe(false);
  });
  it("disconnecting does not free a slot (everyone who ever connected counts), and a counted user can always come back", async () => {
    process.env.GMAIL_USER_CAP = "1";
    const [A, C] = [await signUp("cap2-a@x.example"), await signUp("cap2-c@x.example")];
    await connect(A);
    await disconnectGmail(A.id);
    expect((await startConnect(view(C), ORIGIN)).ok).toBe(false);
    expect((await connect(A)).ok).toBe(true);
  });
  it("at the cap the user is also refused at the callback (a race): permission taken back, nothing stored", async () => {
    process.env.GMAIL_USER_CAP = "1";
    const [A, C] = [await signUp("cap3-a@x.example"), await signUp("cap3-c@x.example")];
    const s = await started(C); // C starts while there is room...
    expect(s.ok).toBe(true);
    await connect(A); // ...then A takes the last slot
    const tx = JSON.parse(s.cookie);
    gm.idEmail = C.email;
    gm.nonce = tx.n;
    expect(await finishConnect(view(C), { origin: ORIGIN, code: "x", state: tx.s, error: null, cookie: s.cookie })).toEqual({ ok: false, error: "full" });
    expect(await connRow(C)).toBeUndefined();
    expect(gm.revoked).toContain(TOKEN_SECRET);
  });
  it("the start route sends a user back with the plain 'full' message and sets no Gmail cookie", async () => {
    process.env.GMAIL_USER_CAP = "0";
    const C = await signUp("cap4-c@x.example");
    as(C);
    const r = await startRoute(req("POST", "/api/gmail/start"));
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toContain("/gmail?error=full");
    expect(r.headers.get("set-cookie") ?? "").not.toContain("hemi_gmail");
  });
});

describe("3. consent step: scope, incremental authorization, CSRF state", () => {
  it("the start route redirects to Google asking only for gmail.readonly, offline access and incremental authorization, with PKCE and an HttpOnly state cookie", async () => {
    const A = await signUp("start-a@x.example");
    as(A);
    const r = await startRoute(req("POST", "/api/gmail/start"));
    expect(r.status).toBe(303);
    const loc = new URL(r.headers.get("location")!);
    expect(loc.origin + loc.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    const q = loc.searchParams;
    expect(q.get("scope")).toBe("openid email https://www.googleapis.com/auth/gmail.readonly");
    expect(q.get("scope")).not.toMatch(/modify|compose|send|\/full|mail\.google\.com/);
    expect(q.get("include_granted_scopes")).toBe("true");
    expect(q.get("access_type")).toBe("offline");
    expect(q.get("code_challenge_method")).toBe("S256");
    expect(q.get("login_hint")).toBe("start-a@x.example");
    expect(q.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/google/callback`);
    const cookie = r.headers.get("set-cookie")!;
    expect(cookie).toMatch(/hemi_gmail=/);
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(decodeURIComponent(cookie.match(/hemi_gmail=([^;]+)/)![1])).toContain(q.get("state")!);
  });
  it("a signed-out visitor and the demo can not start", async () => {
    expect((await startRoute(req("POST", "/api/gmail/start"))).status).toBe(401);
    state.demo = true;
    expect((await startRoute(req("POST", "/api/gmail/start"))).status).toBe(403);
  });
  it("normal sign-in never asks for Gmail (basic scopes only)", async () => {
    const { authUrl } = await import("@/lib/google");
    expect(new URL(authUrl({ clientId: "c", redirectUri: "r", state: "s", nonce: "n", challenge: "ch" })).searchParams.get("scope")).toBe("openid email");
  });
  it("a wrong, missing or unreadable state is refused: no token exchange, nothing stored", async () => {
    const A = await signUp("csrf-a@x.example");
    const s = await started(A);
    const tx = JSON.parse(s.cookie);
    gm.idEmail = A.email;
    gm.nonce = tx.n;
    const bad = { ok: false, error: "state" };
    expect(await finishConnect(view(A), { origin: ORIGIN, code: "c", state: "attacker-state", error: null, cookie: s.cookie })).toEqual(bad);
    expect(await finishConnect(view(A), { origin: ORIGIN, code: "c", state: null, error: null, cookie: s.cookie })).toEqual(bad);
    expect(await finishConnect(view(A), { origin: ORIGIN, code: "c", state: tx.s, error: null, cookie: null })).toEqual(bad);
    expect(await finishConnect(view(A), { origin: ORIGIN, code: "c", state: tx.s, error: null, cookie: "not json" })).toEqual(bad);
    expect(gm.calls.filter((c) => c.url.includes("/token"))).toEqual([]);
    expect(await connRow(A)).toBeUndefined();
  });
  it("a state cookie started by another user is refused (nobody can finish someone else's connection)", async () => {
    const [A, B] = [await signUp("csrf2-a@x.example"), await signUp("csrf2-b@x.example")];
    const s = await started(A);
    const tx = JSON.parse(s.cookie);
    gm.idEmail = B.email;
    gm.nonce = tx.n;
    expect(await finishConnect(view(B), { origin: ORIGIN, code: "c", state: tx.s, error: null, cookie: s.cookie })).toEqual({ ok: false, error: "state" });
    expect(await connRow(B)).toBeUndefined();
  });
  it("the shared Google callback hands the Gmail return trip to the Gmail check (bad state -> /gmail?error=state)", async () => {
    const A = await signUp("csrf3-a@x.example");
    as(A);
    const s = await started(A);
    const r = await authCallback(new Request(`${ORIGIN}/api/auth/google/callback?code=c&state=wrong`, { headers: { host: "localhost:3000", cookie: `hemi_gmail=${encodeURIComponent(s.cookie)}` } }));
    expect(r.headers.get("location")).toContain("/gmail?error=state");
    expect(await connRow(A)).toBeUndefined();
  });
  it("a good return trip through the shared callback connects and goes to the inbox", async () => {
    const A = await signUp("csrf4-a@x.example");
    as(A);
    const s = await started(A);
    const tx = JSON.parse(s.cookie);
    gm.idEmail = A.email;
    gm.nonce = tx.n;
    const r = await authCallback(new Request(`${ORIGIN}/api/auth/google/callback?code=c&state=${tx.s}`, { headers: { host: "localhost:3000", cookie: `hemi_gmail=${encodeURIComponent(s.cookie)}` } }));
    expect(new URL(r.headers.get("location")!).pathname).toBe("/inbox");
    expect(await connRow(A)).toBeDefined();
  });
  it("if the user says no at Google, nothing is stored", async () => {
    const A = await signUp("deny-a@x.example");
    const s = await started(A);
    expect(await finishConnect(view(A), { origin: ORIGIN, code: null, state: JSON.parse(s.cookie).s, error: "access_denied", cookie: s.cookie })).toEqual({ ok: false, error: "denied" });
    expect(await connRow(A)).toBeUndefined();
  });
  it("if the gmail.readonly box was not granted, nothing is stored and the grant is revoked", async () => {
    const A = await signUp("scope-a@x.example");
    gm.scope = "openid email";
    expect(await connect(A)).toEqual({ ok: false, error: "scope" });
    expect(await connRow(A)).toBeUndefined();
    expect(gm.revoked.length).toBe(1);
  });
});

describe("4. the connected Google account must be the one the user signed in with", () => {
  it("refuses a different account, revokes what Google just granted, stores nothing and does not count the user", async () => {
    const A = await signUp("who-a@x.example");
    expect(await connect(A, { email: "sample-sender-08@gmail.com" })).toEqual({ ok: false, error: "mismatch" });
    expect(await connRow(A)).toBeUndefined();
    expect(gm.revoked).toEqual([TOKEN_SECRET]);
    expect((await (await db()).query<{ at: unknown }>("SELECT gmail_first_connected_at at FROM users WHERE id=$1", [A.id]))[0].at).toBeNull();
    expect(gm.calls.some((c) => c.url.includes("gmail.googleapis.com"))).toBe(false);
  });
  it("refuses the same address with a different Google subject id, accepts the right one", async () => {
    const A = await signUp("who2-a@x.example");
    await (await db()).query("UPDATE users SET google_sub='sub-original' WHERE id=$1", [A.id]);
    gm.idSub = "sub-different";
    expect(await connect(A)).toEqual({ ok: false, error: "mismatch" });
    gm.idSub = "sub-original";
    expect((await connect(A)).ok).toBe(true);
  });
  it("is case-insensitive about the address", async () => {
    const A = await signUp("who3-a@x.example");
    expect((await connect(A, { email: "WHO3-A@X.EXAMPLE" })).ok).toBe(true);
  });
});

describe("5. the token is stored encrypted and never leaks", () => {
  it("the refresh token is AES-GCM encrypted at rest, decrypts to the real value, and is not in any response or export", async () => {
    const A = await signUp("tok-a@x.example", { consent: true });
    as(A);
    expect((await connect(A)).ok).toBe(true);
    gm.msgs = many(2);
    const row = await connRow(A);
    expect(row.refresh_token.startsWith("v1:")).toBe(true);
    expect(row.refresh_token).not.toContain(TOKEN_SECRET);
    expect(decrypt(row.refresh_token)).toBe(TOKEN_SECRET);
    expect(JSON.stringify(await (await db()).query("SELECT * FROM gmail_connections WHERE user_id=$1", [A.id]))).not.toContain(TOKEN_SECRET);
    const responses = [await syncRoute(req("POST", "/api/gmail/sync")), await exportRoute(req("GET", "/api/account/export")), await disconnectRoute(req("POST", "/api/gmail/disconnect"))];
    for (const r of responses) expect(await r.text()).not.toContain(TOKEN_SECRET);
  });
  it("is never written to the console", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const A = await signUp("tok2-a@x.example");
    await connect(A);
    gm.msgs = many(1);
    await syncGmail(view(A));
    await disconnectGmail(A.id);
    const out = spies.flatMap((s) => s.mock.calls).flat().map(String).join(" ");
    for (const s of spies) s.mockRestore();
    expect(out).not.toContain(TOKEN_SECRET);
    expect(out).not.toContain("AT-fake");
  });
});

describe("6. sync: what is read and what is stored", () => {
  it("includes Spam and every category, excludes Trash, drafts and mail you only sent; labels and categories are stored", async () => {
    const A = await signUp("sync-a@x.example");
    await connect(A);
    gm.msgs = [
      msg("p1", { labels: ["INBOX", "CATEGORY_PERSONAL"] }),
      msg("p2", { labels: ["INBOX", "CATEGORY_PROMOTIONS"] }),
      msg("p3", { labels: ["INBOX", "CATEGORY_UPDATES"] }),
      msg("p4", { labels: ["INBOX", "CATEGORY_SOCIAL"] }),
      msg("p5", { labels: ["SPAM"] }),
      msg("p6", { labels: ["TRASH", "INBOX"] }),
      msg("p7", { labels: ["SENT"] }),
      msg("p8", { labels: ["DRAFT"] }),
    ];
    const r = await syncGmail(view(A));
    expect(r.ok && r.mode).toBe("first");
    const have = await gmailIds(A);
    expect(have.map((e) => e.id).sort()).toEqual(["g-p1", "g-p2", "g-p3", "g-p4", "g-p5"]);
    expect(Object.fromEntries(have.map((e) => [e.id, e.gmail?.category]))).toEqual({ "g-p1": "primary", "g-p2": "promotions", "g-p3": "updates", "g-p4": "social", "g-p5": "spam" });
    expect(have.find((e) => e.id === "g-p5")?.gmail?.labels).toEqual(["SPAM"]);
    expect(have.every((e) => e.source === "gmail" && e.pasted)).toBe(true);
    const list = decodeURIComponent(gm.calls.find((c) => c.url.includes("/messages?"))!.url);
    expect(list).toContain("includeSpamTrash=true");
    expect(list).toMatch(/newer_than:30d/);
  });
  it("even if Gmail returned a Trash message, it is dropped locally", async () => {
    const A = await signUp("sync2-a@x.example");
    await connect(A);
    gm.leakTrash = true;
    gm.msgs = [msg("t1", { labels: ["TRASH", "INBOX"] }), msg("t2")];
    await syncGmail(view(A));
    expect((await gmailIds(A)).map((e) => e.id)).toEqual(["g-t2"]);
  });
  it("stores sender, subject, date, labels and text; HTML becomes text; the body is size-capped; encoded headers are decoded", async () => {
    const A = await signUp("sync3-a@x.example");
    await connect(A);
    gm.msgs = [
      msg("h1", { subject: "=?UTF-8?B?Q2Fmw6kgY29sbGFi?=", from: '"=?UTF-8?Q?Zo=C3=AB?=" <Zoe@Brand.Example>', text: undefined, html: '<html><head><style>p{color:red}</style></head><body><p>Hello &amp; welcome</p><script>alert(1)</script><p>Budget&nbsp;$800 <a href="https://evil.example/x">click here</a></p></body></html>', replyTo: "Zoe <sample-sender-09@gmail.com>" }),
      msg("h2", { text: "x".repeat(50_000) }),
    ];
    await syncGmail(view(A));
    const all = await getPasted(view(A));
    const e = all.find((x) => x.id === "g-h1")!;
    expect(e.subject).toBe("Café collab");
    expect(e.from).toEqual({ name: "Zoë", address: "zoe@brand.example" });
    expect(e.replyTo).toBe("sample-sender-09@gmail.com");
    expect(e.body).toContain("Hello & welcome");
    expect(e.body).toContain("Budget $800 click here");
    expect(e.body).not.toMatch(/<|alert\(1\)|color:red|evil\.example/);
    expect(new Date(e.receivedAt).getTime()).toBe(msg("h1").date);
    expect(all.find((x) => x.id === "g-h2")!.body.length).toBe(8000);
  });
  it("is stored encrypted and owned by that user", async () => {
    const A = await signUp("sync4-a@x.example");
    await connect(A);
    gm.msgs = [msg("e1", { text: "SECRET-GMAIL-BODY-9876" })];
    await syncGmail(view(A));
    const raw = JSON.stringify(await (await db()).query("SELECT * FROM user_emails WHERE user_id=$1", [A.id]));
    expect(raw).not.toContain("SECRET-GMAIL-BODY-9876");
    expect(raw).not.toContain("maya@glowskincare.example");
    expect((await getPasted(view(A)))[0].body).toContain("SECRET-GMAIL-BODY-9876");
  });
  it("attachments: only file NAMES are kept, the attachment endpoint is never called, and Gmail is only ever read with GET", async () => {
    const A = await signUp("att-a@x.example");
    await connect(A);
    gm.msgs = [msg("a1", { attachments: ["rate-card.pdf", "contract.docx"] })];
    await syncGmail(view(A));
    const e = (await getPasted(view(A))).find((x) => x.id === "g-a1")!;
    expect(e.attachments).toEqual(["rate-card.pdf", "contract.docx"]);
    expect(JSON.stringify(e)).not.toContain("ATT-");
    const calls = gm.calls.filter((c) => c.url.includes("gmail.googleapis.com"));
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.some((c) => /attachments/i.test(c.url))).toBe(false);
    expect(calls.every((c) => c.method === "GET")).toBe(true);
    expect(calls.every((c) => /\/gmail\/v1\/users\/me\/(profile|history|messages)/.test(c.url))).toBe(true);
  });
  it("sync is idempotent and never overwrites an email the user already has (its results stay)", async () => {
    const A = await signUp("idem-a@x.example");
    await connect(A);
    gm.msgs = many(3);
    await syncGmail(view(A));
    await saveAnalysis(view(A), fakeLive("g-m1"));
    gm.historyExpired = true;
    const again = await syncGmail(view(A));
    expect(again.ok && again.added).toBe(0);
    expect((await gmailIds(A)).length).toBe(3);
    expect((await (await db()).query("SELECT 1 FROM user_analyses WHERE user_id=$1 AND email_id='g-m1'", [A.id])).length).toBe(1);
  });
});

describe("7. sync limits and the history id", () => {
  it(`the first import takes at most ${FIRST_IMPORT_MAX} messages and remembers Gmail's history id`, async () => {
    const A = await signUp("lim-a@x.example");
    await connect(A);
    gm.msgs = many(250);
    gm.historyId = 4242;
    const r = await syncGmail(view(A));
    expect(r.ok && r.added).toBe(200);
    expect((await gmailIds(A)).length).toBe(200);
    expect((await connRow(A)).history_id).toBe("4242");
  });
  it(`later syncs add at most ${LATER_SYNC_MAX} new messages and continue where they stopped`, async () => {
    const A = await signUp("lim2-a@x.example");
    await connect(A);
    gm.msgs = many(5);
    gm.historyId = 1000;
    await syncGmail(view(A));
    const extra = Array.from({ length: 150 }, (_, i) => msg(`n${i + 1}`));
    gm.msgs.push(...extra);
    gm.history = extra.map((m, i) => ({ id: String(1001 + i), ids: [m.id] }));
    gm.historyId = 1150;
    const r1 = await syncGmail(view(A));
    expect(r1.ok && r1.mode).toBe("incremental");
    expect(r1.ok && r1.added).toBe(100);
    expect(r1.ok && r1.more).toBe(true);
    expect((await connRow(A)).history_id).toBe("1100");
    const r2 = await syncGmail(view(A));
    expect(r2.ok && r2.added).toBe(50);
    expect(r2.ok && r2.more).toBe(false);
    expect((await connRow(A)).history_id).toBe("1150");
    expect((await gmailIds(A)).length).toBe(155);
  });
  it("an incremental sync asks Gmail only for what was added since the stored history id, and skips Trash", async () => {
    const A = await signUp("lim3-a@x.example");
    await connect(A);
    gm.msgs = many(2);
    gm.historyId = 500;
    await syncGmail(view(A));
    gm.calls = [];
    gm.msgs.push(msg("new1", { labels: ["SPAM"] }));
    gm.history = [{ id: "501", ids: ["new1"], labels: ["SPAM"] }, { id: "502", ids: ["gone"], labels: ["TRASH"] }];
    gm.historyId = 502;
    const r = await syncGmail(view(A));
    expect(r.ok && r.added).toBe(1);
    expect(gm.calls.find((c) => c.url.includes("/history"))!.url).toContain("startHistoryId=500");
    expect(gm.calls.some((c) => c.url.includes("/messages?"))).toBe(false); // no full re-list
    expect(gm.calls.some((c) => c.url.includes("/messages/gone"))).toBe(false); // trashed: never fetched
  });
  it("an expired or invalid history id falls back to re-syncing the last 30 days", async () => {
    const A = await signUp("fall-a@x.example");
    await connect(A);
    gm.msgs = many(3);
    gm.historyId = 10;
    await syncGmail(view(A));
    gm.historyExpired = true;
    gm.msgs.push(msg("late1"), msg("late2"));
    gm.historyId = 99;
    const r = await syncGmail(view(A));
    expect(r.ok && r.mode).toBe("fallback");
    expect(r.ok && r.added).toBe(2);
    expect((await connRow(A)).history_id).toBe("99");
    expect(decodeURIComponent(gm.calls.filter((c) => c.url.includes("/messages?")).at(-1)!.url)).toContain("newer_than:30d");
  });
  it("Gmail rate limits give a friendly message, keep what was saved, and do not advance the history id", async () => {
    const A = await signUp("rate-a@x.example");
    await connect(A);
    gm.msgs = many(3);
    gm.historyId = 7;
    await syncGmail(view(A));
    gm.rateLimit = true;
    gm.msgs.push(msg("z1"));
    gm.history = [{ id: "8", ids: ["z1"] }];
    gm.historyId = 8;
    const r = await syncGmail(view(A));
    expect(r).toMatchObject({ ok: false, status: 429 });
    expect(!r.ok && r.error).toMatch(/limiting how fast/);
    expect((await connRow(A)).history_id).toBe("7");
    expect((await gmailIds(A)).length).toBe(3);
    gm.rateLimit = false;
    expect((await syncGmail(view(A))).ok).toBe(true);
    expect((await gmailIds(A)).length).toBe(4);
  });
  it("the sync endpoint is rate-limited per user (4 a minute) without blocking other users", async () => {
    const [A, B] = [await signUp("rl-a@x.example"), await signUp("rl-b@x.example")];
    await connect(A);
    await connect(B);
    as(A);
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await syncRoute(req("POST", "/api/gmail/sync"))).status);
    expect(codes.slice(0, 4).every((c) => c === 200)).toBe(true);
    expect(codes.slice(4)).toEqual([429, 429]);
    as(B);
    expect((await syncRoute(req("POST", "/api/gmail/sync"))).status).toBe(200);
  });
  it("Gmail being down gives a friendly 503, never a stack trace", async () => {
    const A = await signUp("down-a@x.example");
    await connect(A);
    setGmailConnectFetchForTests((async (i: RequestInfo | URL, init?: RequestInit) => (String(i).includes("gmail.googleapis.com") ? new Response("boom", { status: 500 }) : fakeFetch(i, init))) as typeof fetch);
    const r = await syncGmail(view(A));
    expect(r).toMatchObject({ ok: false, status: 503 });
    expect(JSON.stringify(r)).not.toMatch(/node_modules|stack/);
  });
});

describe("8. expired or revoked permission", () => {
  it("shows the Reconnect message, marks the connection, and recovers after reconnecting", async () => {
    const A = await signUp("exp-a@x.example");
    as(A);
    await connect(A);
    gm.refreshOk = false;
    const r = await syncRoute(req("POST", "/api/gmail/sync"));
    expect(r.status).toBe(409);
    const j = await r.json();
    expect(j.reconnect).toBe(true);
    expect(j.error).toBe(RECONNECT_TEXT);
    expect(j.error).toMatch(/Reconnect Gmail/);
    expect((await getGmailStatus(view(A))).needsReconnect).toBe(true);
    gm.refreshOk = true;
    expect((await connect(A)).ok).toBe(true);
    expect((await getGmailStatus(view(A))).needsReconnect).toBe(false);
    gm.msgs = many(1);
    expect((await syncGmail(view(A))).ok).toBe(true);
  });
  it("a token Gmail rejects mid-sync also asks to reconnect", async () => {
    const A = await signUp("exp2-a@x.example");
    await connect(A);
    setGmailConnectFetchForTests((async (i: RequestInfo | URL, init?: RequestInit) => (String(i).includes("gmail.googleapis.com") ? new Response("{}", { status: 401 }) : fakeFetch(i, init))) as typeof fetch);
    expect(await syncGmail(view(A))).toMatchObject({ ok: false, reconnect: true });
  });
});

describe("9. user isolation on every Gmail route", () => {
  it("B can not sync, read, delete, analyse or export A's Gmail mail, and B's disconnect does not touch A", async () => {
    const [A, B] = [await signUp("iso-a@x.example", { consent: true }), await signUp("iso-b@x.example", { consent: true })];
    await connect(A);
    gm.msgs = [msg("iso1", { text: "A-PRIVATE-GMAIL-TEXT" })];
    await syncGmail(view(A));
    as(B);
    expect((await syncRoute(req("POST", "/api/gmail/sync"))).status).toBe(409); // B has no Gmail connection
    expect((await getEmail(req("GET", "/api/emails/g-iso1"), ctx("g-iso1"))).status).toBe(404);
    expect((await delEmail(req("DELETE", "/api/emails/g-iso1"), ctx("g-iso1"))).status).toBe(404);
    expect((await analyze(req("POST", "/api/analyze", { emailId: "g-iso1" }))).status).toBe(404);
    expect(await (await exportRoute(req("GET", "/api/account/export"))).text()).not.toContain("A-PRIVATE-GMAIL-TEXT");
    expect((await getRows(view(B))).length).toBe(0);
    expect((await disconnectRoute(req("POST", "/api/gmail/disconnect"))).status).toBe(200);
    expect((await gmailIds(A)).length).toBe(1);
    expect(await connRow(A)).toBeDefined();
    expect(gm.revoked).toEqual([]); // B had nothing to revoke, and A's token was not touched
  });
  it("a sync only ever writes to the caller's own inbox", async () => {
    const [A, B] = [await signUp("iso2-a@x.example"), await signUp("iso2-b@x.example")];
    await connect(A);
    await connect(B);
    gm.msgs = many(2);
    await syncGmail(view(A));
    expect((await gmailIds(A)).length).toBe(2);
    expect((await gmailIds(B)).length).toBe(0);
    expect(await getOwnEmail(view(B), "g-m1")).toBeNull();
  });
});

describe("10. no automatic AI on synced mail; the AI runs only on a click, after consent", () => {
  it("sync and the inbox rows run the offline safety checks only: no AI call, no request to any AI service, scams badged", async () => {
    const A = await signUp("ai-a@x.example", { consent: true });
    await connect(A);
    gm.msgs = [
      msg("ok1", { text: "Hi, one reel for $500 please." }),
      msg("sc1", { from: "Pay Desk <desk@brandboost-media.xyz>", replyTo: "sample-sender-10@gmail.com", subject: "URGENT sponsorship payment", text: "You must pay a $150 processing fee within 24 hours to release your $5,000." }),
    ];
    await syncGmail(view(A));
    const rows = await getRows(view(A));
    expect(rows.length).toBe(2);
    const sc = rows.find((r) => r.email.id === "g-sc1")!;
    expect(sc.analysis?.label).toBe("Scam"); // the badge in the inbox list, with no AI
    expect(sc.analysis?.source).not.toBe("live");
    const ok = rows.find((r) => r.email.id === "g-ok1")!;
    expect(ok.analysis?.unjudged).toBe(true);
    expect(ok.analysis?.reason).toMatch(/Not analysed with AI yet/);
    expect(live).not.toHaveBeenCalled();
    expect(gm.calls.some((c) => /generativelanguage|anthropic|groq/.test(c.url))).toBe(false);
  });
  it("Analyse with AI needs the free-mode consent first: without it, no AI call", async () => {
    const A = await signUp("ai2-a@x.example");
    as(A);
    await connect(A);
    gm.msgs = many(1);
    await syncGmail(view(A));
    const r = await analyze(req("POST", "/api/analyze", { emailId: "g-m1" }));
    expect(r.status).toBe(403);
    expect((await r.json()).consent).toBe(true);
    expect(live).not.toHaveBeenCalled();
  });
  it("after consent, clicking Analyse runs the AI for exactly that one message and no other", async () => {
    const A = await signUp("ai3-a@x.example", { consent: true });
    as(A);
    await connect(A);
    gm.msgs = many(3);
    await syncGmail(view(A));
    expect((await analyze(req("POST", "/api/analyze", { emailId: "g-m2" }))).status).toBe(200);
    expect(live).toHaveBeenCalledTimes(1);
    expect((live.mock.calls[0][0] as { id: string }).id).toBe("g-m2");
  });
});

describe("11. disconnect and data control", () => {
  async function setup(email: string) {
    const A = await signUp(email, { consent: true });
    as(A);
    await connect(A);
    gm.msgs = many(3);
    await syncGmail(view(A));
    await savePasted(view(A), { ...getEmails()[0], id: "p-keep", pasted: true, source: "paste" });
    await saveAnalysis(view(A), fakeLive("g-m1"));
    await saveAnalysis(view(A), fakeLive("p-keep"));
    await saveDraft(view(A), { emailId: "g-m1", text: "gmail draft", status: "draft", updatedAt: "" });
    await saveDraft(view(A), { emailId: "p-keep", text: "pasted draft", status: "draft", updatedAt: "" });
    return A;
  }
  const count = async (A: U, t: string, col: string, like: string) => (await (await db()).query(`SELECT 1 FROM ${t} WHERE user_id=$1 AND ${col} LIKE $2`, [A.id, like])).length;

  it("Disconnect revokes the token at Google, deletes Gmail emails, results and drafts, and keeps pasted and uploaded ones", async () => {
    const A = await setup("dis-a@x.example");
    expect((await disconnectRoute(req("POST", "/api/gmail/disconnect"))).status).toBe(200);
    expect(gm.revoked).toEqual([TOKEN_SECRET]);
    expect(await connRow(A)).toBeUndefined();
    expect(await count(A, "user_emails", "id", "g-%")).toBe(0);
    expect(await count(A, "user_analyses", "email_id", "g-%")).toBe(0);
    expect(await count(A, "drafts", "email_id", "g-%")).toBe(0);
    expect(await count(A, "user_emails", "id", "p-%")).toBe(1);
    expect(await count(A, "user_analyses", "email_id", "p-%")).toBe(1);
    expect(await count(A, "drafts", "email_id", "p-%")).toBe(1);
    expect((await getGmailStatus(view(A))).connected).toBe(false);
  });
  it("Delete all my emails also removes the Gmail emails and the token (and revokes it)", async () => {
    const A = await setup("wipe-a@x.example");
    expect((await wipeAll(req("DELETE", "/api/emails"))).status).toBe(200);
    expect(gm.revoked).toEqual([TOKEN_SECRET]);
    expect(await connRow(A)).toBeUndefined();
    expect((await (await db()).query("SELECT 1 FROM user_emails WHERE user_id=$1", [A.id])).length).toBe(0);
  });
  it("Delete my account removes everything, including the token, and revokes it", async () => {
    const A = await setup("acct-a@x.example");
    expect((await deleteAccountRoute(req("POST", "/api/account/delete", { confirm: "DELETE" }))).status).toBe(200);
    expect(gm.revoked).toEqual([TOKEN_SECRET]);
    for (const t of ["gmail_connections", "user_emails", "user_analyses", "drafts"]) expect((await (await db()).query(`SELECT 1 FROM ${t} WHERE user_id=$1`, [A.id])).length, t).toBe(0);
    expect((await (await db()).query("SELECT 1 FROM users WHERE id=$1", [A.id])).length).toBe(0);
  });
  it("deleting still works if Google can not be reached to revoke", async () => {
    const A = await setup("net-a@x.example");
    setGmailConnectFetchForTests((async (i: RequestInfo | URL, init?: RequestInit) => {
      if (String(i).includes("/revoke")) throw new Error("offline");
      return fakeFetch(i, init);
    }) as typeof fetch);
    expect((await disconnectRoute(req("POST", "/api/gmail/disconnect"))).status).toBe(200);
    expect(await connRow(A)).toBeUndefined();
    expect(await count(A, "user_emails", "id", "g-%")).toBe(0);
  });
  it("Export my data includes the Gmail-synced emails and the connection status, never the token", async () => {
    const A = await setup("exp-data-a@x.example");
    const j = await (await exportRoute(req("GET", "/api/account/export"))).json();
    expect(j.emails.filter((e: { source?: string }) => e.source === "gmail").length).toBe(3);
    expect(j.gmail).toMatchObject({ connected: true, googleAccount: A.email });
    expect(JSON.stringify(j)).not.toContain(TOKEN_SECRET);
    expect(JSON.stringify(j)).not.toMatch(/refresh_token|refreshToken/);
  });
  it("one email can be deleted from the inbox like any other, without disconnecting", async () => {
    const A = await setup("one-a@x.example");
    expect((await delEmail(req("DELETE", "/api/emails/g-m1"), ctx("g-m1"))).status).toBe(200);
    expect((await gmailIds(A)).length).toBe(2);
    expect(await connRow(A)).toBeDefined();
  });
});

describe("12. helpers", () => {
  it("categorize", () => {
    expect(categorize(["INBOX"]).category).toBe("primary");
    expect(categorize(["INBOX", "CATEGORY_PROMOTIONS", "Label_9"])).toEqual({ labels: ["INBOX", "CATEGORY_PROMOTIONS"], category: "promotions" });
    expect(categorize(["SPAM", "INBOX"]).category).toBe("spam");
    expect(categorize(["ARCHIVED"]).category).toBe("other");
  });
  it("htmlToText and decodeWords", () => {
    expect(htmlToText("<p>A&nbsp;&amp;&nbsp;B</p><p>C</p><style>x{}</style>")).toBe("A & B\nC");
    expect(htmlToText("<b>&#169; &#x41;</b>")).toBe("© A");
    expect(decodeWords("=?utf-8?q?Caf=C3=A9_deal?=")).toBe("Café deal");
  });
  it("messageToEmail never reads attachment data", () => {
    const e = messageToEmail({ id: "q1", labelIds: ["INBOX"], internalDate: "1", payload: { mimeType: "multipart/mixed", headers: [{ name: "From", value: "a@b.example" }], parts: [{ mimeType: "text/plain", filename: "notes.txt", body: { data: b64("ATTACHED-CONTENT") } }] } });
    expect(JSON.stringify(e)).not.toContain("ATTACHED-CONTENT");
    expect(e.attachments).toEqual(["notes.txt"]);
  });
});

describe("13. the Connect button works under the site's Content-Security-Policy", () => {
  it("the page does not use a form post to Google (form-action 'self' would block the redirect); it uses the fetch button", () => {
    const fs = require("node:fs") as typeof import("node:fs");
    const page = fs.readFileSync("app/(app)/gmail/page.tsx", "utf8");
    expect(page).not.toMatch(/<form[^>]*api\/gmail\/start/);
    expect(page).toContain("GmailConnectButton");
    expect(fs.readFileSync("next.config.mjs", "utf8")).toContain("form-action 'self'");
  });
  it("the start route answers a fetch with JSON {url} and sets the state cookie", async () => {
    const A = await signUp("json-a@x.example");
    as(A);
    const r = await startRoute(new Request(`${ORIGIN}/api/gmail/start`, { method: "POST", headers: { host: "localhost:3000", origin: ORIGIN, accept: "application/json", "x-forwarded-for": "203.0.113.200" } }));
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(new URL(j.url).origin).toBe("https://accounts.google.com");
    expect(r.headers.get("set-cookie")).toMatch(/hemi_gmail=/);
  });
  it("when the beta is full a fetch gets a clear message, not a silent redirect", async () => {
    process.env.GMAIL_USER_CAP = "0";
    const A = await signUp("json-b@x.example");
    as(A);
    const r = await startRoute(new Request(`${ORIGIN}/api/gmail/start`, { method: "POST", headers: { host: "localhost:3000", origin: ORIGIN, accept: "application/json", "x-forwarded-for": "203.0.113.201" } }));
    expect(r.status).toBe(409);
    expect((await r.json()).error).toMatch(/Gmail beta is full/);
  });
  it("signed out gets a 401 the button can explain", async () => {
    const r = await startRoute(new Request(`${ORIGIN}/api/gmail/start`, { method: "POST", headers: { host: "localhost:3000", origin: ORIGIN, accept: "application/json", "x-forwarded-for": "203.0.113.202" } }));
    expect(r.status).toBe(401);
  });
});
