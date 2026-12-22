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
import { demoViewer, userViewer } from "@/lib/viewer";
import { getRows } from "@/lib/data";
import { recordConsent, saveAnalysis } from "@/lib/store";
import type { Analysis } from "@/lib/types";

const saved = { ...process.env };
/** A viewer with a valid uuid made from one hex character. */
const uv = (c: string) => userViewer(`00000000-0000-0000-0000-${c.repeat(12)}`, `${c}@x.example`);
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

/** A user row in the test database (with an optional free-mode consent). */
async function mk(v: ReturnType<typeof uv>, consent = true) {
  await (await db()).query("INSERT INTO users (id, email, name, onboarded_at) VALUES ($1, $2, 'Test', now()) ON CONFLICT DO NOTHING", [v.id, v.email]);
  if (consent) await recordConsent(v);
  return v;
}

describe("database: migrations and seed", () => {
  it("creates every table and starts empty (no seeded or sample rows)", async () => {
    const d = await db();
    const tables = (await d.query<{ table_name: string }>("SELECT table_name FROM information_schema.tables WHERE table_schema='public'")).map((r) => r.table_name);
    for (const t of ["users", "sessions", "login_tokens", "analyses", "drafts", "settings", "user_emails", "user_analyses", "usage_counters", "schema_migrations"]) expect(tables).toContain(t);
    expect((await d.query("SELECT 1 FROM analyses")).length).toBe(0);
    expect((await d.query("SELECT 1 FROM user_emails")).length).toBe(0);
  });
  it("migrations are idempotent", async () => {
    const d = await openLocal();
    expect((await runMigrations(d)).length).toBeGreaterThan(1);
    expect(await runMigrations(d)).toEqual([]);
  });
  it("every user-data table has a user_id that cascades on delete", async () => {
    const d = await db();
    for (const t of ["user_emails", "user_analyses", "drafts", "settings", "sessions"]) {
      const r = await d.query<{ c: number }>(
        "SELECT count(*)::int AS c FROM information_schema.table_constraints tc JOIN information_schema.referential_constraints rc ON rc.constraint_name = tc.constraint_name WHERE tc.table_name = $1 AND tc.constraint_type = 'FOREIGN KEY' AND rc.delete_rule = 'CASCADE'",
        [t],
      );
      expect(r[0].c, t).toBeGreaterThan(0);
    }
  });
});

describe("store: drafts, settings, own emails, encryption", () => {
  it("a brand saved as 'Glow Skincare. We' is shown clean when read", async () => {
    const v = await mk(uv("b"));
    const a = { emailId: "p-old", label: "Real deal", confidence: 80, reason: "x", signs: [], deal: { brand: { value: "Glow Skincare. We", quote: "Glow Skincare. We" }, contact: { value: null, quote: null }, budget: { value: null, quote: null }, deliverables: { value: null, quote: null }, deadline: { value: null, quote: null }, usageRights: { value: null, quote: null } }, draft: null, source: "live", analyzedAt: new Date().toISOString(), injections: [], notes: [] } as unknown as Analysis;
    await saveAnalysis(v, a);
    expect((await getAnalyses(v))["p-old"].deal.brand.value).toBe("Glow Skincare");
  });
  it("keeps drafts and settings per user", async () => {
    const a = await mk(uv("a")), b = await mk(uv("b"));
    await saveDraft(a, { emailId: "e02", text: "mine", status: "approved", updatedAt: "" });
    expect((await getDrafts(a)).e02).toMatchObject({ text: "mine", status: "approved" });
    expect((await getDrafts(b)).e02).toBeUndefined();
    await saveSettings(a, { managerName: "Zed", agencyName: "Z", signature: "s" });
    expect((await getSettings(a)).managerName).toBe("Zed");
    expect((await getSettings(b)).managerName).not.toBe("Zed");
  });
  it("the demo can read samples but can not write anything", async () => {
    const dm = demoViewer();
    await expect(savePasted(dm, { ...getEmails()[0], id: "p-x", pasted: true })).rejects.toThrow(/read-only/i);
    await expect(saveDraft(dm, { emailId: "e02", text: "x", status: "draft", updatedAt: "" })).rejects.toThrow(/read-only/i);
    expect(await getPasted(dm)).toEqual([]);
    expect((await getRows(dm)).length).toBe(25);
  });
  it("stores email bodies, results and drafts encrypted, and returns them decrypted", async () => {
    const u = await mk(uv("c"));
    const email = { ...getEmails()[0], id: "p-secret1", pasted: true, body: "SECRET-BODY-TEXT-12345" };
    await savePasted(u, email);
    await saveAnalysis(u, { ...fakeLive("p-secret1"), reason: "SECRET-REASON-TEXT" });
    await saveDraft(u, { emailId: "p-secret1", text: "SECRET-DRAFT-TEXT", status: "draft", updatedAt: "" });
    const d = await db();
    const raw = JSON.stringify([await d.query("SELECT * FROM user_emails WHERE user_id=$1", [u.id]), await d.query("SELECT * FROM user_analyses WHERE user_id=$1", [u.id]), await d.query("SELECT * FROM drafts WHERE user_id=$1", [u.id])]);
    for (const secret of ["SECRET-BODY-TEXT", "SECRET-REASON-TEXT", "SECRET-DRAFT-TEXT"]) expect(raw).not.toContain(secret);
    expect((await getPasted(u))[0].body).toBe("SECRET-BODY-TEXT-12345");
    expect((await getAnalyses(u))["p-secret1"].reason).toBe("SECRET-REASON-TEXT");
    expect((await getDrafts(u))["p-secret1"].text).toBe("SECRET-DRAFT-TEXT");
  });
  it("a user's result is cached for that user only (no second AI call for them, none shared with others)", async () => {
    live.mockReset();
    live.mockResolvedValue(fakeLive("e03"));
    const v = await mk(uv("e"));
    const e03 = getEmails().find((e) => e.id === "e03")!;
    const r1 = await analyzeEmail({ viewer: v, email: e03, persist: "owner", ipKey: "ip2", geminiKey: null });
    const r2 = await analyzeEmail({ viewer: await mk(uv("f")), email: e03, persist: "owner", ipKey: "ip3", geminiKey: null });
    expect(r1.ok && !r1.cached).toBe(true);
    expect(r2.ok && !r2.cached).toBe(true); // another user does not get this user's result
    expect((await analyzeEmail({ viewer: v, email: e03, persist: "owner", ipKey: "ip2", geminiKey: null }) as { cached: boolean }).cached).toBe(true);
    expect(live).toHaveBeenCalledTimes(2);
    expect((await getAnalyses(v)).e03.source).toBe("live");
  });
  it("a failed AI call does not use up the user's daily allowance, and shows a friendly message", async () => {
    live.mockReset();
    live.mockResolvedValue({ ...fakeLive("e04"), source: "demo-rules", notes: ["The AI call failed (Gemini HTTP 429: RESOURCE_EXHAUSTED secret-detail)"] });
    process.env.LIMIT_USER_DAILY = "1";
    const v = await mk(uv("9"));
    const e04 = getEmails().find((e) => e.id === "e04")!;
    const r = await analyzeEmail({ viewer: v, email: e04, persist: "owner", ipKey: "ip-fail", geminiKey: null });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toMatch(/come back tomorrow/i);
      expect(r.error).not.toMatch(/429|RESOURCE|secret-detail|HTTP/);
    }
    live.mockResolvedValue(fakeLive("e04"));
    expect((await analyzeEmail({ viewer: v, email: e04, persist: "owner", ipKey: "ip-fail", geminiKey: null })).ok).toBe(true);
  });
});

describe("daily limits", () => {
  it("a counter never goes past its limit, even with simultaneous requests", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => bump("t-atomic", "k", 3)));
    expect(results.filter(Boolean).length).toBe(3);
  });
  it("enforces per-visitor, per-IP and global caps with clear messages, and rolls back", async () => {
    process.env.LIMIT_USER_DAILY = "2";
    process.env.LIMIT_IP_DAILY = "100";
    process.env.LIMIT_GLOBAL_DAILY = "100";
    const v = uv("1");
    expect((await reserve(v, "ipA", false)).ok).toBe(true);
    expect((await reserve(v, "ipA", false)).ok).toBe(true);
    const third = await reserve(v, "ipA", false);
    expect(third.ok).toBe(false);
    if (!third.ok) {
      expect(third.scope).toBe("user");
      expect(third.message).toMatch(/come back tomorrow/i);
      expect(third.message).toMatch(/saved results/i);
      expect(third.message).toMatch(/00:00 UTC/);
    }
    // the IP counter was rolled back when the visitor cap failed: only 2 were really used
    const ipRow = await (await db()).query<{ count: number }>("SELECT count FROM usage_counters WHERE scope='ip' AND key='ipA' AND day=current_date");
    expect(ipRow[0].count).toBe(2);

    process.env.LIMIT_GLOBAL_DAILY = "1"; // global counter already holds >= 2 from above
    const g = await reserve(uv("2"), "ipB", false);
    expect(g.ok).toBe(false);
    if (!g.ok) expect(g.scope).toBe("global");

    process.env.LIMIT_GLOBAL_DAILY = "1000";
    process.env.LIMIT_IP_DAILY = "1";
    expect((await reserve(uv("3"), "ipC", false)).ok).toBe(true);
    const ip = await reserve(uv("4"), "ipC", false);
    expect(!ip.ok && ip.scope).toBe("ip");
  });
  it("with the visitor's own key the visitor and global caps do not apply", async () => {
    process.env.LIMIT_USER_DAILY = "0";
    process.env.LIMIT_GLOBAL_DAILY = "0";
    expect((await reserve(uv("5"), "ipD", true)).ok).toBe(true);
  });
  it("a limit of 0 blocks everything, including the first request of the day", async () => {
    expect(await bump("t-zero", "k", 0)).toBe(false);
    process.env.LIMIT_GLOBAL_DAILY = "0";
    const r = await reserve(uv("6"), "ipZ", false);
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
    expect((await viewerFromCookies(token, undefined))).toMatchObject({ kind: "user", email: "sess@example.com", id: u.id });
    await destroySession(token);
    expect(await viewerFromCookies(token, undefined)).toBeNull();
    const t2 = await createSession(u.id);
    await (await db()).query("UPDATE sessions SET expires_at = now() - interval '1 second'");
    expect(await viewerFromCookies(t2, undefined)).toBeNull();
  });
  it("the demo flag makes a demo viewer; junk does not", async () => {
    expect(await viewerFromCookies(undefined, "1")).toMatchObject({ kind: "demo" });
    expect(await viewerFromCookies(undefined, "yes")).toBeNull();
    expect(await viewerFromCookies("bogus", undefined)).toBeNull();
  });
  it("Google: checks issuer, audience, expiry, nonce and verified email", () => {
    const now = 1_000_000;
    const c = { sub: "1", email: "A@B.example", email_verified: true, aud: "cid", iss: "https://accounts.google.com", exp: now + 60, nonce: "n" };
    expect(checkClaims(c, "cid", "n", now)).toEqual({ sub: "1", email: "a@b.example" });
    expect(() => checkClaims({ ...c, aud: "other" }, "cid", "n", now)).toThrow();
    expect(() => checkClaims({ ...c, iss: "https://evil.example" }, "cid", "n", now)).toThrow();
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
    expect(isOwner(userViewer("u", "someone@else.example"))).toBe(false);
    expect(isOwner(demoViewer())).toBe(false);
    expect(isOwner(null)).toBe(false);
    delete process.env.GMAIL_REFRESH_TOKEN;
    expect(isOwner(userViewer("u", "owner@example.com"))).toBe(false);
    process.env.GMAIL_REFRESH_TOKEN = "rt"; process.env.OWNER_GMAIL_ENABLED = "false";
    expect(isOwner(userViewer("u", "owner@example.com"))).toBe(false);
  });
  const b64 = (s: string) => Buffer.from(s).toString("base64url");
  const msg = (id: string, labels: string[]) => ({ id, labelIds: labels, internalDate: "1700000000000", payload: { mimeType: "text/plain", headers: [{ name: "From", value: "Brand Co <hi@brand.example>" }, { name: "Subject", value: "Offer" }], body: { data: b64("Hello there") } } });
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
    expect(e?.from.address).toBe("hi@brand.example");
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
