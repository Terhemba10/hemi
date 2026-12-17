import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const live = vi.fn();
vi.mock("@/lib/pipeline", async (orig) => ({ ...(await orig<typeof import("@/lib/pipeline")>()), analyzeLive: (...a: unknown[]) => live(...a), hasApiKey: () => true }));

import { analyzeEmail } from "@/lib/analysis-service";
import { consumeLoginToken, createLoginToken, createSession, destroySession, sha256, upsertUser, viewerFromCookies } from "@/lib/auth";
import { db, resetDbForTests, runMigrations, openLocal } from "@/lib/db";
import { getEmails } from "@/lib/data";
import { guard, ownGeminiKey } from "@/lib/guard";
import { checkClaims, authUrl, newTransaction } from "@/lib/google";
import { LABEL_NAME, getLabeled, isOwner, listLabeled, setGmailFetchForTests } from "@/lib/gmail";
import { bump, ipKey, reserve } from "@/lib/limits";
import { complete, resetCooldowns, setFetchForTests, withUserGeminiKey } from "@/lib/providers";
import { getAnalyses, getDrafts, getPasted, saveDraft, savePasted, saveSettings, getSettings } from "@/lib/store";
import { sandboxViewer, userViewer } from "@/lib/viewer";
import type { Analysis } from "@/lib/types";

const saved = { ...process.env };
beforeAll(() => {
  delete process.env.DATABASE_URL;
  resetDbForTests();
});
afterEach(() => {
  process.env = { ...saved };
  delete process.env.DATABASE_URL;
  setFetchForTests(null);
  setGmailFetchForTests(null);
});
afterAll(() => resetDbForTests());

const fakeLive = (emailId: string): Analysis => ({ emailId, label: "Real deal", confidence: 90, reason: "ok", signs: [], deal: {} as Analysis["deal"], draft: "Hi", source: "live", provider: "gemini", model: "m", analyzedAt: new Date().toISOString(), notes: [] });

describe("database: migrations and seed", () => {
  it("creates every table and seeds the 25 made-up saved results into the shared scope", async () => {
    const d = await db();
    const tables = (await d.query<{ table_name: string }>("SELECT table_name FROM information_schema.tables WHERE table_schema='public'")).map((r) => r.table_name);
    for (const t of ["users", "sessions", "login_tokens", "analyses", "drafts", "settings", "pasted_emails", "usage_counters", "schema_migrations"]) expect(tables).toContain(t);
    const n = await d.query<{ c: number }>("SELECT count(*)::int AS c FROM analyses WHERE scope='shared' AND kind='saved'");
    expect(n[0].c).toBe(25);
  });
  it("migrations are idempotent", async () => {
    const d = await openLocal();
    expect((await runMigrations(d)).length).toBeGreaterThan(0);
    expect(await runMigrations(d)).toEqual([]);
  });
});

describe("store: drafts, settings, pasted emails", () => {
  it("keeps drafts and settings per viewer", async () => {
    const a = sandboxViewer("a".repeat(32)), b = sandboxViewer("b".repeat(32));
    await saveDraft(a, { emailId: "e02", text: "mine", status: "approved", updatedAt: "" });
    expect((await getDrafts(a)).e02).toMatchObject({ text: "mine", status: "approved" });
    expect((await getDrafts(b)).e02).toBeUndefined();
    await saveSettings(a, { managerName: "Zed", agencyName: "Z", signature: "s" });
    expect((await getSettings(a)).managerName).toBe("Zed");
    expect((await getSettings(b)).managerName).toBe("Alex Morgan");
  });
  it("the sandbox cannot store pasted emails; signed-in users can, privately", async () => {
    const sb = sandboxViewer("c".repeat(32));
    const email = { ...getEmails()[0], id: "p-test1", pasted: true };
    await expect(savePasted(sb, email)).rejects.toThrow(/sandbox/i);
    expect(await getPasted(sb)).toEqual([]);
    const u1 = userViewer("11111111-1111-1111-1111-111111111111", "u1@x.com"), u2 = userViewer("22222222-2222-2222-2222-222222222222", "u2@x.com");
    await (await db()).query("INSERT INTO users (id,email) VALUES ($1,'u1@x.com'),($2,'u2@x.com') ON CONFLICT DO NOTHING", [u1.id, u2.id]);
    await savePasted(u1, email);
    expect((await getPasted(u1)).map((e) => e.id)).toEqual(["p-test1"]);
    expect(await getPasted(u2)).toEqual([]);
  });
  it("sandbox analysis with persist=none writes nothing to the database", async () => {
    live.mockResolvedValue(fakeLive("p-x"));
    const d = await db();
    const before = (await d.query<{ c: number }>("SELECT (SELECT count(*) FROM analyses)::int + (SELECT count(*) FROM pasted_emails)::int AS c"))[0].c;
    const r = await analyzeEmail({ viewer: sandboxViewer("d".repeat(32)), email: { ...getEmails()[0], id: "p-x", pasted: true }, persist: "none", ipKey: "ip1", geminiKey: null });
    expect(r.ok).toBe(true);
    const after = (await d.query<{ c: number }>("SELECT (SELECT count(*) FROM analyses)::int + (SELECT count(*) FROM pasted_emails)::int AS c"))[0].c;
    expect(after).toBe(before);
  });
  it("sample results are cached once in the shared scope and reused (no second AI call)", async () => {
    live.mockReset();
    live.mockResolvedValue(fakeLive("e03"));
    const v = sandboxViewer("e".repeat(32));
    const e03 = getEmails().find((e) => e.id === "e03")!;
    const r1 = await analyzeEmail({ viewer: v, email: e03, persist: "shared", ipKey: "ip2", geminiKey: null });
    const r2 = await analyzeEmail({ viewer: sandboxViewer("f".repeat(32)), email: e03, persist: "shared", ipKey: "ip3", geminiKey: null });
    expect(r1.ok && !r1.cached).toBe(true);
    expect(r2.ok && r2.cached).toBe(true);
    expect(live).toHaveBeenCalledTimes(1);
    expect((await getAnalyses(v)).e03.source).toBe("live");
  });
  it("a failed AI call does not use up the visitor's daily allowance", async () => {
    live.mockReset();
    live.mockResolvedValue({ ...fakeLive("e04"), source: "offline", notes: ["The AI call failed (x)"] });
    process.env.LIMIT_VISITOR_DAILY = "1";
    const v = sandboxViewer("9".repeat(32));
    const e04 = getEmails().find((e) => e.id === "e04")!;
    const r = await analyzeEmail({ viewer: v, email: e04, persist: "shared", ipKey: "ip-fail", geminiKey: null });
    expect(r.ok).toBe(false);
    live.mockResolvedValue(fakeLive("e04"));
    expect((await analyzeEmail({ viewer: v, email: e04, persist: "shared", ipKey: "ip-fail", geminiKey: null })).ok).toBe(true);
  });
});

describe("daily limits", () => {
  it("a counter never goes past its limit, even with simultaneous requests", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => bump("t-atomic", "k", 3)));
    expect(results.filter(Boolean).length).toBe(3);
  });
  it("enforces per-visitor, per-IP and global caps with clear messages, and rolls back", async () => {
    process.env.LIMIT_VISITOR_DAILY = "2";
    process.env.LIMIT_IP_DAILY = "100";
    process.env.LIMIT_GLOBAL_DAILY = "100";
    const v = sandboxViewer("1".repeat(32));
    expect((await reserve(v, "ipA", false)).ok).toBe(true);
    expect((await reserve(v, "ipA", false)).ok).toBe(true);
    const third = await reserve(v, "ipA", false);
    expect(third.ok).toBe(false);
    if (!third.ok) {
      expect(third.scope).toBe("visitor");
      expect(third.message).toMatch(/Saved results are still available/);
      expect(third.message).toMatch(/00:00 UTC/);
    }
    // the IP counter was rolled back when the visitor cap failed: only 2 were really used
    const ipRow = await (await db()).query<{ count: number }>("SELECT count FROM usage_counters WHERE scope='ip' AND key='ipA' AND day=current_date");
    expect(ipRow[0].count).toBe(2);

    process.env.LIMIT_GLOBAL_DAILY = "1"; // global counter already holds >= 2 from above
    const g = await reserve(sandboxViewer("2".repeat(32)), "ipB", false);
    expect(g.ok).toBe(false);
    if (!g.ok) expect(g.scope).toBe("global");

    process.env.LIMIT_GLOBAL_DAILY = "1000";
    process.env.LIMIT_IP_DAILY = "1";
    expect((await reserve(sandboxViewer("3".repeat(32)), "ipC", false)).ok).toBe(true);
    const ip = await reserve(sandboxViewer("4".repeat(32)), "ipC", false);
    expect(!ip.ok && ip.scope).toBe("ip");
  });
  it("with the visitor's own key the visitor and global caps do not apply", async () => {
    process.env.LIMIT_VISITOR_DAILY = "0";
    process.env.LIMIT_GLOBAL_DAILY = "0";
    expect((await reserve(sandboxViewer("5".repeat(32)), "ipD", true)).ok).toBe(true);
  });
  it("a limit of 0 blocks everything, including the first request of the day", async () => {
    expect(await bump("t-zero", "k", 0)).toBe(false);
    process.env.LIMIT_GLOBAL_DAILY = "0";
    const r = await reserve(sandboxViewer("6".repeat(32)), "ipZ", false);
    expect(r.ok).toBe(false);
  });
  it("stores only a salted hash of the IP address", () => {
    expect(ipKey("203.0.113.9")).not.toContain("203");
    expect(ipKey("203.0.113.9")).toBe(ipKey("203.0.113.9"));
  });
});

describe("API guard", () => {
  const post = (body: string, h: Record<string, string> = {}) => new Request("http://localhost:3000/api/x", { method: "POST", body, headers: { host: "localhost:3000", origin: "http://localhost:3000", "content-type": "application/json", "x-forwarded-for": "198.51.100." + Math.floor(Math.random() * 200), ...h } });
  it("accepts a normal same-origin JSON request", async () => {
    const g = await guard(post('{"a":1}'));
    expect(g instanceof Response ? null : g.body).toEqual({ a: 1 });
  });
  const status = async (req: Request, o?: { maxBytes?: number }) => ((await guard(req, o)) as Response).status;
  it("rejects other origins, non-JSON, bad JSON and oversized bodies", async () => {
    expect(await status(post("{}", { origin: "https://evil.example" }))).toBe(403);
    expect(await status(post("{}", { "content-type": "text/plain" }))).toBe(415);
    expect(await status(post("{nope"))).toBe(400);
    expect(await status(post("[1]"))).toBe(400);
    expect(await status(post(JSON.stringify({ a: "x".repeat(500) })), { maxBytes: 100 })).toBe(413);
  });
  it("rate-limits one IP per minute", async () => {
    const h = { "x-forwarded-for": "192.0.2.77" };
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await guard(post("{}", h), { rpm: 3 });
      codes.push(r instanceof Response ? r.status : 200);
    }
    expect(codes).toEqual([200, 200, 200, 429, 429, 429]);
  });
  it("only accepts a well-formed own key header", () => {
    expect(ownGeminiKey(new Headers({ "x-hemi-gemini-key": "AIzaSyFAKE_key-0123456789abcdef" }))).toBe("AIzaSyFAKE_key-0123456789abcdef");
    expect(ownGeminiKey(new Headers({ "x-hemi-gemini-key": "short" }))).toBeNull();
    expect(ownGeminiKey(new Headers({ "x-hemi-gemini-key": "has space and $ymbols 0123456789" }))).toBeNull();
  });
});

describe("own Gemini key", () => {
  const OWN = "AIzaOWN-visitor-key-0123456789";
  const ok = (t: string) => new Response(JSON.stringify({ status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: t }] }] }), { status: 200 });
  beforeEach(() => {
    resetCooldowns();
    Object.assign(process.env, { GEMINI_API_KEY: "AIzaSERVER-key-0123456789abc", GROQ_API_KEY: "gsk_server_0123456789abcdef", AI_RETRY_BASE_MS: "0", GEMINI_MIN_INTERVAL_MS: "0", GROQ_MIN_INTERVAL_MS: "0" });
  });
  const REQ = { system: "s", user: "u", maxTokens: 50, json: false };
  it("uses the visitor's key, not the server's", async () => {
    const seen: string[] = [];
    setFetchForTests(async (_u, init) => { seen.push(String((init!.headers as Record<string, string>)["x-goog-api-key"])); return ok("hi"); });
    await withUserGeminiKey(OWN, () => complete(REQ));
    expect(seen).toEqual([OWN]);
  });
  it("never falls back to the server's keys, and scrubs the key from errors", async () => {
    const urls: string[] = [];
    setFetchForTests(async (u) => { urls.push(String(u)); return new Response(JSON.stringify({ error: { message: `API key ${OWN} is invalid` } }), { status: 400 }); });
    const err = await withUserGeminiKey(OWN, () => complete(REQ)).catch((e) => e as Error);
    expect((err as Error).message).not.toContain(OWN);
    expect(urls.every((u) => u.includes("googleapis"))).toBe(true); // no Groq fallback with the server key
  });
  it("is never written to the database or the logs", async () => {
    const spy = vi.spyOn(console, "log"), spy2 = vi.spyOn(console, "error");
    setFetchForTests(async () => ok("hi"));
    await withUserGeminiKey(OWN, () => complete(REQ));
    const d = await db();
    const dump = JSON.stringify(await d.query("SELECT * FROM usage_counters"));
    expect(dump).not.toContain(OWN);
    expect(JSON.stringify([...spy.mock.calls, ...spy2.mock.calls])).not.toContain(OWN);
    spy.mockRestore(); spy2.mockRestore();
  });
});

describe("accounts and sessions", () => {
  it("sign-in links work once and expire", async () => {
    const t = await createLoginToken("Me@Example.com");
    expect(await consumeLoginToken(t)).toBe("me@example.com");
    expect(await consumeLoginToken(t)).toBeNull();
    expect(await consumeLoginToken("not-a-token")).toBeNull();
    const t2 = await createLoginToken("late@example.com");
    await (await db()).query("UPDATE login_tokens SET expires_at = now() - interval '1 minute' WHERE token_hash=$1", [sha256(t2)]);
    expect(await consumeLoginToken(t2)).toBeNull();
  });
  it("sessions are looked up by hash, and end on sign-out or expiry", async () => {
    const u = await upsertUser("sess@example.com");
    const token = await createSession(u.id);
    const rows = await (await db()).query<{ id_hash: string }>("SELECT id_hash FROM sessions WHERE user_id=$1", [u.id]);
    expect(rows.some((r) => r.id_hash === token)).toBe(false); // raw token is never stored
    expect((await viewerFromCookies(token, undefined))).toMatchObject({ kind: "user", email: "sess@example.com", owner: `user:${u.id}` });
    await destroySession(token);
    expect(await viewerFromCookies(token, undefined)).toBeNull();
    const t2 = await createSession(u.id);
    await (await db()).query("UPDATE sessions SET expires_at = now() - interval '1 second'");
    expect(await viewerFromCookies(t2, undefined)).toBeNull();
  });
  it("a visitor cookie makes a sandbox viewer; junk does not", async () => {
    expect(await viewerFromCookies(undefined, "a".repeat(32))).toMatchObject({ kind: "sandbox" });
    expect(await viewerFromCookies(undefined, "../../etc")).toBeNull();
    expect(await viewerFromCookies("bogus", undefined)).toBeNull();
  });
  it("Google: checks issuer, audience, expiry, nonce and verified email", () => {
    const now = 1_000_000;
    const c = { sub: "1", email: "A@B.com", email_verified: true, aud: "cid", iss: "https://accounts.google.com", exp: now + 60, nonce: "n" };
    expect(checkClaims(c, "cid", "n", now)).toEqual({ sub: "1", email: "a@b.com" });
    expect(() => checkClaims({ ...c, aud: "other" }, "cid", "n", now)).toThrow();
    expect(() => checkClaims({ ...c, iss: "https://evil.com" }, "cid", "n", now)).toThrow();
    expect(() => checkClaims({ ...c, exp: now - 1 }, "cid", "n", now)).toThrow();
    expect(() => checkClaims({ ...c, nonce: "x" }, "cid", "n", now)).toThrow();
    expect(() => checkClaims({ ...c, email_verified: false }, "cid", "n", now)).toThrow();
  });
  it("Google auth URL asks only for openid email, with PKCE S256 and state", () => {
    const t = newTransaction();
    const u = new URL(authUrl({ clientId: "cid", redirectUri: "http://x/cb", state: t.state, nonce: t.nonce, challenge: t.challenge }));
    expect(u.searchParams.get("scope")).toBe("openid email");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("state")).toBe(t.state);
  });
});

describe("owner Gmail mode", () => {
  const on = () => Object.assign(process.env, { OWNER_GMAIL_ENABLED: "true", OWNER_EMAIL: "owner@example.com", GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "sec", GMAIL_REFRESH_TOKEN: "rt" });
  it("is off by default, and only ever on for the owner's signed-in account", () => {
    expect(isOwner(userViewer("u", "owner@example.com"))).toBe(false);
    on();
    expect(isOwner(userViewer("u", "Owner@Example.com"))).toBe(true);
    expect(isOwner(userViewer("u", "someone@else.com"))).toBe(false);
    expect(isOwner(sandboxViewer("a".repeat(32)))).toBe(false);
    expect(isOwner(null)).toBe(false);
    delete process.env.GMAIL_REFRESH_TOKEN;
    expect(isOwner(userViewer("u", "owner@example.com"))).toBe(false);
    process.env.GMAIL_REFRESH_TOKEN = "rt"; process.env.OWNER_GMAIL_ENABLED = "false";
    expect(isOwner(userViewer("u", "owner@example.com"))).toBe(false);
  });
  const b64 = (s: string) => Buffer.from(s).toString("base64url");
  const msg = (id: string, labels: string[]) => ({ id, labelIds: labels, internalDate: "1700000000000", payload: { mimeType: "text/plain", headers: [{ name: "From", value: "Brand Co <hi@brand.co>" }, { name: "Subject", value: "Offer" }], body: { data: b64("Hello there") } } });
  function fakeGmail() {
    const calls: { url: string; method: string }[] = [];
    setGmailFetchForTests(async (u, init) => {
      const url = String(u), method = init?.method ?? "GET";
      calls.push({ url, method });
      const j = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
      if (url.startsWith("https://oauth2.googleapis.com/token")) return j({ access_token: "at" });
      if (url.includes("/labels")) return j({ labels: [{ id: "L1", name: LABEL_NAME }, { id: "L2", name: "Other" }] });
      if (url.includes("/messages/msg-in-1")) return j(msg("msg-in-1", ["L1"]));
      if (url.includes("/messages/msg-out-1")) return j(msg("msg-out-1", ["INBOX"]));
      if (url.includes("/messages")) return j({ messages: [{ id: "msg-in-1" }] });
      return new Response("{}", { status: 404 });
    });
    return calls;
  }
  it("makes only GET requests to Gmail (plus the token refresh POST), and only to labels/messages", async () => {
    on();
    const calls = fakeGmail();
    expect((await listLabeled()).map((m) => m.id)).toEqual(["msg-in-1"]);
    const e = await getLabeled("msg-in-1", "maya");
    expect(e?.from.address).toBe("hi@brand.co");
    const gmail = calls.filter((c) => c.url.includes("gmail.googleapis.com"));
    expect(gmail.length).toBeGreaterThan(0);
    expect(gmail.every((c) => c.method === "GET")).toBe(true);
    expect(calls.filter((c) => c.method !== "GET").every((c) => c.url.startsWith("https://oauth2.googleapis.com/token"))).toBe(true);
    expect(gmail.every((c) => /\/gmail\/v1\/users\/me\/(labels|messages)/.test(c.url))).toBe(true);
    expect(gmail.some((c) => /send|modify|delete|trash|drafts/i.test(new URL(c.url).pathname))).toBe(false);
  });
  it("refuses messages that do not carry the 'Hemi test' label", async () => {
    on();
    fakeGmail();
    expect(await getLabeled("msg-out-1", "maya")).toBeNull();
    expect(await getLabeled("../../settings", "maya")).toBeNull();
  });
});
