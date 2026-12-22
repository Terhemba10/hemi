/** Regressions from the pre-demo QA pass. */
import fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../lib/client-fetch";
import { getBrands, getCreator, getEmails, getNow, getSavedDemoAnalyses, nowFor } from "../lib/data";
import { analyzeOffline } from "../lib/pipeline";
import { DEFAULT_SETTINGS } from "../lib/settings-default";
import { plainNote } from "../lib/store";
import { decodeWords, parseEmailFile } from "../lib/email-file";
import { guard } from "../lib/guard";
import { parseAmount, parseMoney } from "../lib/money";
import { rankDeals } from "../lib/priority";
import { emptyDeal } from "../lib/parse";
import { detectSignals } from "../lib/signals";
import type { Analysis, Email } from "../lib/types";

const read = (f: string) => fs.readFileSync(f, "utf8");

describe("rate limit is counted per route", () => {
  const req = (path: string, ip: string, method = "POST") => new Request(`http://h.test${path}`, { method, headers: { host: "h.test", origin: "http://h.test", "x-forwarded-for": ip } });
  const status = async (r: ReturnType<typeof guard>) => {
    const g = await r;
    return "status" in g ? g.status : 200;
  };
  it("browsing other routes does not use up the delete-account limit", async () => {
    const ip = "203.0.113.77";
    for (let i = 0; i < 12; i++) await guard(req("/api/drafts", ip), { method: "none", rpm: 60 });
    expect(await status(guard(req("/api/account/delete", ip), { method: "none", rpm: 5 }))).toBe(200);
  });
  it("still limits one route, with ids counted together", async () => {
    const ip = "203.0.113.78";
    for (let i = 0; i < 3; i++) expect(await status(guard(req(`/api/emails/p-${i}`, ip, "DELETE"), { method: "none", rpm: 3 }))).toBe(200);
    expect(await status(guard(req("/api/emails/p-9", ip, "DELETE"), { method: "none", rpm: 3 }))).toBe(429);
  });
});

describe("friendly errors in forms and buttons", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("turns a network failure and an HTML error page into plain sentences", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
    expect((await api("/x")).error).toMatch(/Could not reach Hemi/);
    vi.stubGlobal("fetch", async () => new Response("<html>500</html>", { status: 500 }));
    const r = await api("/x");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/Something went wrong on our side/);
    vi.stubGlobal("fetch", async () => Response.json({ error: "Too many requests." }, { status: 429 }));
    expect((await api("/x")).error).toBe("Too many requests.");
  });
  it("is what the forms use, and there are error and 404 pages", () => {
    for (const f of ["PasteBox", "SettingsForm", "DraftEditor", "SamplesButton", "DangerZone"]) expect(read(`components/${f}.tsx`)).toContain("await api(");
    for (const f of ["error", "global-error", "not-found"]) expect(fs.existsSync(`app/${f}.tsx`)).toBe(true);
  });
});

describe("long pasted emails", () => {
  it("are shortened, not rejected", () => {
    expect(read("app/api/paste/route.ts")).toContain("maxBytes: 200_000");
    expect(read("app/api/paste/route.ts")).toContain("clip(b.body, 8000)");
  });
});

describe("encoded .eml headers", () => {
  it("decodes non-English names and subjects", () => {
    const e = parseEmailFile("From: =?UTF-8?B?Sm9zw6kgR2FyY8OtYQ==?= <jose@casaluz.example>\nSubject: =?UTF-8?Q?Colaboraci=C3=B3n_pagada?=\n\nHola");
    expect(e.fromName).toBe("José García");
    expect(e.subject).toBe("Colaboración pagada");
    expect(decodeWords("=?bad-charset?B?aGk=?=")).toBe("=?bad-charset?B?aGk=?=");
    expect(decodeWords("Plain subject")).toBe("Plain subject");
  });
});

describe("currencies", () => {
  it("does not read other dollars or codes as US dollars", () => {
    expect(parseAmount("CA$900")).toMatchObject({ amount: 900, currency: "CAD" });
    expect(parseAmount("$500 AUD")).toMatchObject({ amount: 500, currency: "AUD" });
    expect(parseAmount("₦500,000")).toMatchObject({ amount: 500000, currency: "NGN" });
    expect(parseAmount("CAD 750")).toMatchObject({ amount: 750, currency: "CAD" });
    expect(parseMoney("CA$900")).toBeNull();
    expect(parseMoney("USD 500")).toBe(500);
    expect(parseMoney("$900 USD 2 reels")).toBe(900);
    expect(parseMoney("Budget: $2,400")).toBe(2400);
  });
});

describe("real emails use the real clock", () => {
  const email = { id: "p-1", pasted: true, receivedAt: new Date(Date.now() - 3 * 864e5).toISOString() } as Email;
  const analysis = (deadline: string) => ({ label: "Real deal", deal: { ...emptyDeal(), deadline: { value: deadline, quote: null } }, notes: [], confidence: 90 }) as unknown as Analysis;
  it("counts waiting time from today, and says when a deadline has passed", () => {
    const [r] = rankDeals([{ email, analysis: analysis("2020-01-05") }], nowFor);
    expect(r.waited).toMatch(/^3d/);
    expect(r.why[0]).toBe("Deadline has passed");
    for (const f of ["inbox/page", "inbox/[id]/page", "deals/page"]) expect(read(`app/(app)/${f}.tsx`)).not.toContain("getNow");
  });
});

describe("phone width and contrast", () => {
  it("lets long unbroken subjects and addresses wrap on the email page", () => {
    expect(read("app/(app)/inbox/[id]/page.tsx").match(/min-w-0[^"]*\[overflow-wrap:anywhere\]/g)).toHaveLength(2);
  });
  it("keeps the closed mobile menu out of the keyboard order", () => {
    expect(read("components/AppShell.tsx")).toContain("inert={!open}");
    expect(read("components/AppShell.tsx")).toContain("openerRef.current?.focus()");
  });
  it("has avatar colours that white initials can be read on", () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const c of JSON.parse(read("data/creators.json"))) expect(1.05 / (lum(c.color) + 0.05), c.name).toBeGreaterThanOrEqual(4.5);
  });
});

describe("hidden instructions are listed once", () => {
  it("does not repeat the same block of the injection sample", () => {
    const email = getEmails().find((e) => e.id === "e17")!;
    const spans = detectSignals(email, getBrands()).injectionSpans;
    for (const [i, a] of spans.entries()) for (const b of spans.slice(i + 1)) expect(b.start).toBeGreaterThanOrEqual(a.end);
    const saved = getSavedDemoAnalyses().find((a) => a.emailId === "e17")!;
    expect(saved.injections!.length).toBe(spans.length);
  });
});

describe("wording on real users' results", () => {
  const email = { id: "p-9", creatorId: "me", pasted: true, from: { name: "Lukas", address: "lukas@fernwerk.example" }, replyTo: null, subject: "Paid video", receivedAt: new Date().toISOString(), attachments: [], body: "We are Fernwerk and want 1 video. Budget: 1.500 €." } as Email;
  it("never compares with a minimum rate the user does not have", () => {
    const me = { ...getCreator(getEmails()[0].creatorId)!, id: "me", name: "Qa", minRate: 0 };
    const a = analyzeOffline(email, me, getBrands(), DEFAULT_SETTINGS, new Date());
    expect(a.notes.join(" ")).not.toContain("minimum rate");
  });
  it("keeps raw provider errors off the page", () => {
    const raw = "Fallback used: Gemini x failed: HTTP 429: Rate limit exceeded https://aistudio.example";
    expect(plainNote(raw)).toBe("The main AI model was busy, so a backup model read this email.");
    expect(plainNote("The AI call failed (HTTP 500 secret detail), so Hemi used its offline rules instead.")).not.toContain("500");
    expect(plainNote("Budget is low.")).toBe("Budget is low.");
  });
});

describe("an email no AI has read", () => {
  it("does not claim the AI is busy", () => {
    expect(read("lib/data.ts")).toContain("hasApiKey() ? NOT_ANALYSED");
    expect(read("app/(app)/inbox/[id]/page.tsx")).not.toContain("AI_UNAVAILABLE_TEXT");
  });
});

describe("the saved demo results", () => {
  it("match what Hemi does today (run `npm run demo:generate` if this fails)", () => {
    const saved = getSavedDemoAnalyses();
    for (const e of getEmails()) {
      const now = analyzeOffline(e, getCreator(e.creatorId)!, getBrands(), DEFAULT_SETTINGS, getNow(), "demo-saved");
      expect(saved.find((a) => a.emailId === e.id), e.id).toEqual(JSON.parse(JSON.stringify(now)));
    }
  });
});
