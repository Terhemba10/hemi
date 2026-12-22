import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state = { cookie: "" as string, demo: false };
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (n === "hemi_session" && state.cookie ? { value: state.cookie } : n === "hemi_demo" && state.demo ? { value: "1" } : undefined) }),
  headers: async () => new Headers(),
}));
const live = vi.fn();
vi.mock("@/lib/pipeline", async (orig) => ({ ...(await orig<typeof import("@/lib/pipeline")>()), analyzeLive: (...a: unknown[]) => live(...a), hasApiKey: () => true }));

import { createSession, upsertUser } from "@/lib/auth";
import { db, resetDbForTests } from "@/lib/db";
import { getEmails } from "@/lib/data";
import { getAnalyses, getDrafts, getOwnEmail, getPasted, getProfile, saveAnalysis, savePasted } from "@/lib/store";
import { getRows } from "@/lib/data";
import { POST as samplesRoute } from "@/app/api/samples/route";
import { DELETE as wipeAll } from "@/app/api/emails/route";
import { POST as analyze } from "@/app/api/analyze/route";
import { POST as paste } from "@/app/api/paste/route";
import { DELETE as delDraft, POST as saveDraftRoute } from "@/app/api/drafts/route";
import { DELETE as delEmail, GET as getEmail } from "@/app/api/emails/[id]/route";
import { POST as settingsRoute } from "@/app/api/settings/route";
import { POST as consentRoute } from "@/app/api/consent/route";
import { POST as onboardingRoute } from "@/app/api/onboarding/route";
import { GET as exportRoute } from "@/app/api/account/export/route";
import { POST as deleteAccountRoute } from "@/app/api/account/delete/route";
import { POST as demoStart } from "@/app/api/demo/start/route";
import type { Analysis } from "@/lib/types";

const saved = { ...process.env };
let ipn = 0;
const req = (method: string, path: string, body?: unknown) =>
  new Request(`http://localhost:3000${path}`, {
    method,
    headers: { host: "localhost:3000", origin: "http://localhost:3000", "content-type": "application/json", "x-forwarded-for": `198.51.100.${(ipn++ % 250) + 1}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const fakeLive = (emailId: string): Analysis => ({ emailId, label: "Real deal", confidence: 90, reason: "ok", signs: [], deal: {} as Analysis["deal"], draft: "Hi there", source: "live", provider: "gemini", model: "m", analyzedAt: new Date().toISOString(), notes: [] });

async function signUp(email: string, opts: { consent?: boolean; onboarded?: boolean } = {}) {
  const u = await upsertUser(email, undefined);
  const token = await createSession(u.id);
  const d = await db();
  if (opts.onboarded !== false) await d.query("UPDATE users SET name='N', email_kind='brand', onboarded_at=now() WHERE id=$1", [u.id]);
  if (opts.consent) await d.query("UPDATE users SET free_consent_at=now() WHERE id=$1", [u.id]);
  return { id: u.id, token, email };
}
/** Puts one of the user's own emails in their inbox (as if pasted) and returns its id. */
async function addOwn(U: { id: string; email: string }, n: string) {
  await savePasted({ kind: "user", id: U.id, email: U.email }, { ...getEmails()[0], id: "p-" + n, pasted: true });
  return "p-" + n;
}
const as = (u: { token: string } | null) => { state.cookie = u?.token ?? ""; state.demo = false; };
const pasteBody = (text = "Hi, we would like to sponsor you. Budget $2,000. Call +1 415 555 0134.") => ({ fromAddress: "jane.doe@brandco.example", fromName: "Jane", subject: "Sponsorship", body: text });

beforeAll(() => { delete process.env.DATABASE_URL; resetDbForTests(); });
beforeEach(() => { live.mockReset(); live.mockImplementation(async (e: { id: string }) => fakeLive(e.id)); process.env.GEMINI_PLAN = "free"; });
afterEach(() => { process.env = { ...saved }; delete process.env.DATABASE_URL; as(null); });
afterAll(() => resetDbForTests());

describe("authorization: user A can never reach user B's items (404, never 403)", () => {
  let A: Awaited<ReturnType<typeof signUp>>, B: Awaited<ReturnType<typeof signUp>>, idA = "";
  beforeAll(async () => {
    live.mockImplementation(async (e: { id: string }) => fakeLive(e.id));
    process.env.GEMINI_PLAN = "free";
    A = await signUp("a-owner@x.example", { consent: true });
    B = await signUp("b-intruder@x.example", { consent: true });
    as(A);
    const r = await paste(req("POST", "/api/paste", pasteBody("Sponsorship offer from A's brand, budget $2,000 for one video.")));
    idA = (await r.json()).id;
    expect(idA).toMatch(/^p-/);
    expect((await saveDraftRoute(req("POST", "/api/drafts", { emailId: idA, text: "A's draft", status: "draft" }))).status).toBe(200);
  });

  it("A can read, analyse and edit their own email", async () => {
    as(A);
    expect((await getEmail(req("GET", `/api/emails/${idA}`), ctx(idA))).status).toBe(200);
    expect((await analyze(req("POST", "/api/analyze", { emailId: idA }))).status).toBe(200);
  });
  it("GET /api/emails/:id", async () => { as(B); const r = await getEmail(req("GET", `/api/emails/${idA}`), ctx(idA)); expect(r.status).toBe(404); expect(JSON.stringify(await r.json())).not.toContain("sponsor"); });
  it("DELETE /api/emails/:id (and the email survives)", async () => {
    as(B);
    expect((await delEmail(req("DELETE", `/api/emails/${idA}`), ctx(idA))).status).toBe(404);
    expect(await getOwnEmail({ kind: "user", id: A.id, email: A.email }, idA)).not.toBeNull();
  });
  it("POST /api/analyze", async () => { as(B); expect((await analyze(req("POST", "/api/analyze", { emailId: idA }))).status).toBe(404); });
  it("POST /api/drafts (update) on A's email", async () => {
    as(B);
    expect((await saveDraftRoute(req("POST", "/api/drafts", { emailId: idA, text: "hijack", status: "approved" }))).status).toBe(404);
    as(A);
    expect((await getDrafts({ kind: "user", id: A.id, email: A.email }))[idA].text).toBe("A's draft");
  });
  it("DELETE /api/drafts", async () => {
    as(B);
    expect((await delDraft(req("DELETE", "/api/drafts", { emailId: idA }))).status).toBe(404);
    expect(Object.keys(await getDrafts({ kind: "user", id: A.id, email: A.email }))).toContain(idA);
  });
  it("B's lists, results and export never include A's data", async () => {
    const vb = { kind: "user" as const, id: B.id, email: B.email };
    expect(await getPasted(vb)).toEqual([]);
    expect((await getAnalyses(vb))[idA]).toBeUndefined();
    as(B);
    const exp = await (await exportRoute(req("GET", "/api/account/export"))).text();
    expect(exp).not.toContain(idA);
    expect(exp).not.toContain("A's draft");
  });
  it("settings are per user", async () => {
    as(A);
    await settingsRoute(req("POST", "/api/settings", { managerName: "Alice", agencyName: "", signature: "A" }));
    as(B);
    await settingsRoute(req("POST", "/api/settings", { managerName: "Bob", agencyName: "", signature: "B" }));
    const rows = await (await db()).query<{ user_id: string; data: { managerName: string } }>("SELECT user_id, data FROM settings WHERE user_id = ANY($1)", [[A.id, B.id]]);
    expect(rows.find((r) => r.user_id === A.id)!.data.managerName).toBe("Alice");
    expect(rows.find((r) => r.user_id === B.id)!.data.managerName).toBe("Bob");
  });
  it("signed-out requests get 401, and a guessed id never works for them either", async () => {
    as(null);
    expect((await getEmail(req("GET", `/api/emails/${idA}`), ctx(idA))).status).toBe(401);
    expect((await analyze(req("POST", "/api/analyze", { emailId: idA }))).status).toBe(401);
    expect((await paste(req("POST", "/api/paste", pasteBody()))).status).toBe(401);
  });
  it("the demo is read-only: every write route says so", async () => {
    state.cookie = ""; state.demo = true;
    for (const r of [await paste(req("POST", "/api/paste", pasteBody())), await analyze(req("POST", "/api/analyze", { emailId: "e02" })), await saveDraftRoute(req("POST", "/api/drafts", { emailId: "e02", text: "x" })), await settingsRoute(req("POST", "/api/settings", { managerName: "x" })), await consentRoute(req("POST", "/api/consent", { accepted: true }))]) expect(r.status).toBe(403);
  });
});

describe("account export and deletion", () => {
  it("exports everything for the user, decrypted, and deleting the account removes all of it", async () => {
    const U = await signUp("gone@x.example", { consent: true });
    const other = await signUp("stays@x.example", { consent: true });
    as(U);
    const id = (await (await paste(req("POST", "/api/paste", pasteBody("Please reply about the SPONSOR-BODY-77 campaign, $900.")))).json()).id;
    await saveDraftRoute(req("POST", "/api/drafts", { emailId: id, text: "my draft text", status: "draft" }));
    const exp = JSON.parse(await (await exportRoute(req("GET", "/api/account/export"))).text());
    expect(exp.account.email).toBe("gone@x.example");
    expect(exp.emails[0].body).toContain("SPONSOR-BODY-77");
    expect(exp.results.length).toBe(1);
    expect(exp.drafts[0].text).toBe("my draft text");
    expect(JSON.stringify(exp)).not.toContain("token");

    // confirmation required
    expect((await deleteAccountRoute(req("POST", "/api/account/delete", {}))).status).toBe(400);
    expect((await deleteAccountRoute(req("POST", "/api/account/delete", { confirm: "yes" }))).status).toBe(400);
    expect((await db().then((d) => d.query("SELECT 1 FROM users WHERE id=$1", [U.id]))).length).toBe(1);

    expect((await deleteAccountRoute(req("POST", "/api/account/delete", { confirm: "DELETE" }))).status).toBe(200);
    const d = await db();
    for (const [t, col] of [["users", "id"], ["sessions", "user_id"], ["user_emails", "user_id"], ["user_analyses", "user_id"], ["drafts", "user_id"], ["settings", "user_id"]] as const)
      expect((await d.query(`SELECT 1 FROM ${t} WHERE ${col}=$1`, [U.id])).length, t).toBe(0);
    expect((await d.query("SELECT 1 FROM usage_counters WHERE scope='user' AND key=$1", [U.id])).length).toBe(0);
    // the old session no longer works, and the other user is untouched
    as(U);
    expect((await getEmail(req("GET", `/api/emails/${id}`), ctx(id))).status).toBe(401);
    expect((await d.query("SELECT 1 FROM users WHERE id=$1", [other.id])).length).toBe(1);
  });
});

describe("onboarding and first sign-in", () => {
  it("a new user is not onboarded until name and kind are saved", async () => {
    const U = await signUp("new@x.example", { onboarded: false });
    const v = { kind: "user" as const, id: U.id, email: U.email };
    expect((await getProfile(v))?.onboarded).toBe(false);
    as(U);
    expect((await onboardingRoute(req("POST", "/api/onboarding", { name: "", kind: "brand" }))).status).toBe(400);
    expect((await onboardingRoute(req("POST", "/api/onboarding", { name: "Sam", kind: "spaceship" }))).status).toBe(400);
    expect((await onboardingRoute(req("POST", "/api/onboarding", { name: "Sam", kind: "clients" }))).status).toBe(200);
    expect(await getProfile(v)).toMatchObject({ onboarded: true, name: "Sam", kind: "clients" });
  });
  it("Try the demo sets only a flag cookie", async () => {
    const r = await demoStart(req("POST", "/api/demo/start"));
    expect(r.status).toBe(303);
    expect(r.headers.get("set-cookie")).toMatch(/hemi_demo=1/);
  });
});

describe("free mode: consent, offline-only, limits, paid switch", () => {
  it("without consent: AI is refused, pasted emails get offline checks only, nothing reaches the AI", async () => {
    const U = await signUp("noconsent@x.example", { consent: false });
    as(U);
    const sample = await analyze(req("POST", "/api/analyze", { emailId: await addOwn(U, "e03") }));
    expect(sample.status).toBe(403);
    expect((await sample.json()).consent).toBe(true);
    const r = await (await paste(req("POST", "/api/paste", pasteBody()))).json();
    expect(r.aiUsed).toBe(false);
    expect(r.consent).toBe(true);
    expect(live).not.toHaveBeenCalled();
    const a = (await getAnalyses({ kind: "user", id: U.id, email: U.email }))[r.id];
    expect(a).toBeUndefined(); // no stored AI result; the page shows the offline safety checks
  });
  it("consent is stored with a timestamp, then AI works", async () => {
    const U = await signUp("consenting@x.example", { consent: false });
    as(U);
    expect((await consentRoute(req("POST", "/api/consent", { accepted: false }))).status).toBe(400);
    expect((await consentRoute(req("POST", "/api/consent", { accepted: true }))).status).toBe(200);
    const p = await getProfile({ kind: "user", id: U.id, email: U.email });
    expect(p?.consentAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect((await analyze(req("POST", "/api/analyze", { emailId: await addOwn(U, "e05") }))).status).toBe(200);
    expect(live).toHaveBeenCalledTimes(1);
  });
  it("paid plan skips the consent screen", async () => {
    process.env.GEMINI_PLAN = "paid";
    const U = await signUp("paidmode@x.example", { consent: false });
    as(U);
    expect((await analyze(req("POST", "/api/analyze", { emailId: await addOwn(U, "e06") }))).status).toBe(200);
    expect(live).toHaveBeenCalledTimes(1);
  });
  it("an unknown GEMINI_PLAN value means free (safe default)", async () => {
    process.env.GEMINI_PLAN = "enterprise";
    const U = await signUp("unknownplan@x.example", { consent: false });
    as(U);
    expect((await analyze(req("POST", "/api/analyze", { emailId: await addOwn(U, "e07") }))).status).toBe(403);
  });
  it("when the daily limit is reached: friendly message, saved results stay, nothing is charged twice", async () => {
    process.env.LIMIT_USER_DAILY = "1";
    const U = await signUp("limited@x.example", { consent: true });
    as(U);
    expect((await analyze(req("POST", "/api/analyze", { emailId: await addOwn(U, "e08") }))).status).toBe(200);
    const r = await analyze(req("POST", "/api/analyze", { emailId: await addOwn(U, "e09") }));
    expect(r.status).toBe(429);
    const j = await r.json();
    expect(j.capped).toBe("user");
    expect(j.error).toMatch(/come back tomorrow/i);
    expect(j.error).toMatch(/saved results/i);
    expect((await getAnalyses({ kind: "user", id: U.id, email: U.email }))["p-e08"].source).toBe("live"); // still there
    expect(live).toHaveBeenCalledTimes(1);
  });
  it("the site-wide cap stops everyone with a friendly message", async () => {
    process.env.LIMIT_GLOBAL_DAILY = "0";
    const U = await signUp("globalcap@x.example", { consent: true });
    as(U);
    const r = await analyze(req("POST", "/api/analyze", { emailId: await addOwn(U, "e10") }));
    expect(r.status).toBe(429);
    expect((await r.json()).capped).toBe("global");
  });
});

describe("saveAnalysis keeps other users' results apart", () => {
  it("per-user results are stored under the owner only", async () => {
    const A = await signUp("sa-a@x.example"), B = await signUp("sa-b@x.example");
    await saveAnalysis({ kind: "user", id: A.id, email: A.email }, fakeLive("p-own"));
    expect((await getAnalyses({ kind: "user", id: B.id, email: B.email }))["p-own"]).toBeUndefined();
    expect(getEmails().length).toBe(25);
  });
});

describe("clean start: real accounts show only their own data", () => {
  const view = (U: { id: string; email: string }) => ({ kind: "user" as const, id: U.id, email: U.email });
  it("a brand-new user sees zero emails, zero results and zero drafts", async () => {
    const U = await signUp("fresh@x.example", { consent: true });
    expect(await getRows(view(U))).toEqual([]);
    expect(await getAnalyses(view(U))).toEqual({});
    expect(await getDrafts(view(U))).toEqual({});
    const d = await db();
    for (const t of ["user_emails", "user_analyses", "drafts"]) expect((await d.query(`SELECT 1 FROM ${t} WHERE user_id=$1`, [U.id])).length, t).toBe(0);
  });
  it("signing up and onboarding never put sample emails in the account", async () => {
    const U = await signUp("onboarding-clean@x.example", { onboarded: false });
    as(U);
    expect((await onboardingRoute(req("POST", "/api/onboarding", { name: "Sam", kind: "brand" }))).status).toBe(200);
    expect(await getRows(view(U))).toEqual([]);
  });
  it("the database starts with no seeded or shared analyses", async () => {
    expect((await (await db()).query("SELECT 1 FROM analyses")).length).toBe(0);
  });
  it("the demo still shows the 25 sample emails from code, and stores nothing", async () => {
    const d = await db();
    const before = JSON.stringify([await d.query("SELECT count(*) FROM user_emails"), await d.query("SELECT count(*) FROM user_analyses"), await d.query("SELECT count(*) FROM users")]);
    state.cookie = ""; state.demo = true;
    expect((await getRows({ kind: "demo", id: "demo" })).length).toBe(25);
    expect(JSON.stringify([await d.query("SELECT count(*) FROM user_emails"), await d.query("SELECT count(*) FROM user_analyses"), await d.query("SELECT count(*) FROM users")])).toBe(before);
  });
  it("Load sample emails is optional: samples are flagged, can be removed, and only touch the caller", async () => {
    const A = await signUp("samples-a@x.example", { consent: true }), B = await signUp("samples-b@x.example", { consent: true });
    as(A);
    const own = await addOwn(A, "keepme");
    expect((await samplesRoute(req("POST", "/api/samples", { action: "load" }))).status).toBe(200);
    const rows = await getRows(view(A));
    expect(rows.filter((r) => r.email.sample).length).toBe(25);
    expect(rows.every((r) => r.email.sample || r.email.id === own)).toBe(true);
    expect(rows.find((r) => r.email.sample)!.email.id).toMatch(/^s-/);
    expect(await getRows(view(B))).toEqual([]); // B is untouched
    expect((await samplesRoute(req("POST", "/api/samples", { action: "remove" }))).status).toBe(200);
    const after = await getRows(view(A));
    expect(after.map((r) => r.email.id)).toEqual([own]); // own email survives
    expect((await (await db()).query("SELECT 1 FROM user_analyses WHERE user_id=$1 AND email_id LIKE 's-%'", [A.id])).length).toBe(0);
  });
  it("signed-out and demo visitors can not load samples", async () => {
    as(null);
    expect((await samplesRoute(req("POST", "/api/samples", { action: "load" }))).status).toBe(401);
    state.demo = true;
    expect((await samplesRoute(req("POST", "/api/samples", { action: "load" }))).status).toBe(403);
  });
});

describe("deleting emails", () => {
  const view = (U: { id: string; email: string }) => ({ kind: "user" as const, id: U.id, email: U.email });
  const del = (id: string) => delEmail(req("DELETE", `/api/emails/${id}`), ctx(id));
  const count = async (t: string, col: string, U: { id: string }) => (await (await db()).query(`SELECT 1 FROM ${t} WHERE user_id=$1 AND ${col} LIKE 'p-%'`, [U.id])).length;

  async function withData(U: { id: string; email: string; token: string }, n: string) {
    as(U);
    const id = await addOwn(U, n);
    await saveAnalysis(view(U), fakeLive(id));
    expect((await saveDraftRoute(req("POST", "/api/drafts", { emailId: id, text: "draft for " + n, status: "draft" }))).status).toBe(200);
    return id;
  }

  it("the owner deletes an email and its result and draft are removed too, then it is gone", async () => {
    const A = await signUp("del-a@x.example", { consent: true });
    const id = await withData(A, "d1");
    expect(await count("user_emails", "id", A)).toBe(1);
    expect(await count("user_analyses", "email_id", A)).toBe(1);
    expect(await count("drafts", "email_id", A)).toBe(1);
    expect((await del(id)).status).toBe(200);
    expect(await count("user_emails", "id", A)).toBe(0);
    expect(await count("user_analyses", "email_id", A)).toBe(0);
    expect(await count("drafts", "email_id", A)).toBe(0);
    expect((await getEmail(req("GET", `/api/emails/${id}`), ctx(id))).status).toBe(404);
    expect((await del(id)).status).toBe(404); // second delete: already gone
    expect(await getRows(view(A))).toEqual([]);
  });

  it("another user gets 404 and nothing is removed", async () => {
    const A = await signUp("del-owner@x.example", { consent: true }), B = await signUp("del-other@x.example", { consent: true });
    const id = await withData(A, "d2");
    as(B);
    expect((await del(id)).status).toBe(404);
    expect((await del("p-doesnotexist")).status).toBe(404); // same answer as a missing id
    expect(await count("user_emails", "id", A)).toBe(1);
    expect(await count("user_analyses", "email_id", A)).toBe(1);
    expect(await count("drafts", "email_id", A)).toBe(1);
  });

  it("signed-out visitors and the demo can not delete (401 / 403)", async () => {
    const A = await signUp("del-auth@x.example");
    const id = await withData(A, "d3");
    as(null);
    expect((await del(id)).status).toBe(401);
    state.demo = true;
    expect((await del(id)).status).toBe(403);
    expect(await count("user_emails", "id", A)).toBe(1);
  });

  it("Delete all my emails removes only the caller's emails, results and drafts; the account and settings stay", async () => {
    const A = await signUp("wipe-a@x.example", { consent: true }), B = await signUp("wipe-b@x.example", { consent: true });
    await withData(A, "w1");
    await withData(A, "w2");
    await withData(B, "w3");
    as(A);
    await settingsRoute(req("POST", "/api/settings", { managerName: "Keep Me", agencyName: "", signature: "k" }));
    const r = await wipeAll(req("DELETE", "/api/emails"));
    expect(r.status).toBe(200);
    expect((await r.json()).deleted).toBe(2);
    for (const [t, c] of [["user_emails", "id"], ["user_analyses", "email_id"], ["drafts", "email_id"]] as const) {
      expect(await count(t, c, A), t).toBe(0);
      expect(await count(t, c, B), `${t} (other user)`).toBe(1);
    }
    expect((await (await db()).query("SELECT 1 FROM users WHERE id=$1", [A.id])).length).toBe(1);
    expect((await (await db()).query("SELECT 1 FROM settings WHERE user_id=$1", [A.id])).length).toBe(1);
    expect((await getProfile(view(A)))?.consentAt).toBeTruthy();
    state.demo = true; state.cookie = "";
    expect((await wipeAll(req("DELETE", "/api/emails"))).status).toBe(403);
  });
});
