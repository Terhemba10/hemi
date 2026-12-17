import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { complete, configuredProviders, modelsFor, redact, resetCooldowns, setFetchForTests } from "@/lib/providers";
import { HttpError, parseRetryAfterMs, withRetry } from "@/lib/retry";
import { schedule } from "@/lib/queue";
import { hasApiKey } from "@/lib/pipeline";

const GKEY = "AIzaFAKE-gemini-key-0123456789";
const QKEY = "gsk_FAKE-groq-key-0123456789";
const REQ = { system: "SYS", user: "USER", maxTokens: 500, json: true };

const geminiOk = (text: string) => new Response(JSON.stringify({ status: "completed", steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text }] }] }), { status: 200 });
const groqOk = (text: string) => new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200 });
const fail = (status: number, msg = "nope", headers: Record<string, string> = {}) => new Response(JSON.stringify({ error: { message: msg } }), { status, headers });

const saved = { ...process.env };
beforeEach(() => {
  resetCooldowns();
  for (const k of ["GEMINI_API_KEY", "GROQ_API_KEY", "ANTHROPIC_API_KEY", "AI_PRIMARY", "GEMINI_MODEL", "GEMINI_FALLBACK_MODEL", "GROQ_MODEL"]) delete process.env[k];
  Object.assign(process.env, { AI_RETRY_BASE_MS: "0", GEMINI_MIN_INTERVAL_MS: "0", GROQ_MIN_INTERVAL_MS: "0", CLAUDE_MIN_INTERVAL_MS: "0" });
});
afterEach(() => {
  setFetchForTests(null);
  process.env = { ...saved };
});

describe("provider selection", () => {
  it("is in demo mode only when no provider key is set", () => {
    expect(hasApiKey()).toBe(false);
    process.env.GROQ_API_KEY = QKEY;
    expect(hasApiKey()).toBe(true);
  });
  it("treats an empty key (as in .env.example) as not set", () => {
    process.env.GEMINI_API_KEY = "";
    process.env.GROQ_API_KEY = "   ";
    expect(configuredProviders()).toEqual([]);
  });
  it("puts Gemini first, then Groq, then Claude, and defaults to the requested models", () => {
    Object.assign(process.env, { GEMINI_API_KEY: GKEY, GROQ_API_KEY: QKEY, ANTHROPIC_API_KEY: "sk-ant-fake-123456" });
    expect(configuredProviders()).toEqual(["gemini", "groq", "claude"]);
    expect(modelsFor("gemini")[0]).toBe("gemini-3.8-flash");
    expect(modelsFor("groq")).toEqual(["openai/gpt-oss-120b"]);
    process.env.AI_PRIMARY = "claude";
    expect(configuredProviders()[0]).toBe("claude");
  });
  it("throws when nothing is configured", async () => {
    await expect(complete(REQ)).rejects.toThrow(/No AI provider/);
  });
});

describe("Gemini", () => {
  beforeEach(() => void (process.env.GEMINI_API_KEY = GKEY));

  it("sends the documented Interactions request and reads the model_output text", async () => {
    const f = vi.fn(async () => geminiOk('{"ok":true}'));
    setFetchForTests(f as unknown as typeof fetch);
    const c = await complete(REQ);
    expect(c).toMatchObject({ text: '{"ok":true}', provider: "gemini", model: "gemini-3.8-flash" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(GKEY);
    expect(url).not.toContain(GKEY); // key goes in a header, never the URL
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ model: "gemini-3.8-flash", input: "USER", system_instruction: "SYS" });
    expect(body.generation_config).toMatchObject({ max_output_tokens: 500, thinking_level: "low" });
    expect(body.response_format.mime_type).toBe("application/json");
    expect(JSON.stringify(body)).not.toContain(GKEY);
  });

  it("does not ask for JSON when writing a draft", async () => {
    const f = vi.fn(async () => geminiOk("Hi!"));
    setFetchForTests(f as unknown as typeof fetch);
    await complete({ ...REQ, json: false });
    expect(JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).response_format).toBeUndefined();
  });

  it("retries on 429 and 503, then succeeds", async () => {
    const f = vi.fn().mockResolvedValueOnce(fail(429)).mockResolvedValueOnce(fail(503)).mockResolvedValueOnce(geminiOk("done"));
    setFetchForTests(f as unknown as typeof fetch);
    const c = await complete(REQ);
    expect(c.text).toBe("done");
    expect(f).toHaveBeenCalledTimes(3);
    expect(c.model).toBe("gemini-3.8-flash");
  });

  it("switches to the fallback Gemini model when the main one stays overloaded", async () => {
    const f = vi.fn(async (_u: string, init: RequestInit) => (JSON.parse(init.body as string).model === "gemini-3.8-flash" ? fail(503, "high demand") : geminiOk("ok")));
    setFetchForTests(f as unknown as typeof fetch);
    const c = await complete(REQ);
    expect(c.model).toBe("gemini-3.5-flash-lite");
    expect(c.skipped.join(" ")).toMatch(/gemini-3\.8-flash failed/);
  });

  it("does not retry a bad key (401) and does not leak the key in the error", async () => {
    const f = vi.fn(async () => fail(401, `API key ${GKEY} is invalid`));
    setFetchForTests(f as unknown as typeof fetch);
    const err = await complete(REQ).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect(f).toHaveBeenCalledTimes(1);
    expect((err as Error).message).not.toContain(GKEY);
  });

  it("treats an incomplete response as a failure", async () => {
    setFetchForTests((async () => new Response(JSON.stringify({ status: "incomplete", steps: [] }), { status: 200 })) as unknown as typeof fetch);
    await expect(complete(REQ)).rejects.toThrow();
  });
});

describe("Groq (optional fallback)", () => {
  it("is never called when no GROQ_API_KEY is set", async () => {
    process.env.GEMINI_API_KEY = GKEY;
    const f = vi.fn(async () => fail(500));
    setFetchForTests(f as unknown as typeof fetch);
    await expect(complete(REQ)).rejects.toThrow();
    for (const call of f.mock.calls as unknown as [string][]) expect(call[0]).not.toContain("groq.com");
  });

  it("answers when Gemini is down, with the documented request shape", async () => {
    Object.assign(process.env, { GEMINI_API_KEY: GKEY, GROQ_API_KEY: QKEY });
    const f = vi.fn(async (u: string) => (u.includes("groq.com") ? groqOk('{"label":"Scam"}') : fail(503)));
    setFetchForTests(f as unknown as typeof fetch);
    const c = await complete(REQ);
    expect(c).toMatchObject({ provider: "groq", model: "openai/gpt-oss-120b", text: '{"label":"Scam"}' });
    const call = (f.mock.calls as unknown as [string, RequestInit][]).find((x) => x[0].includes("groq.com"))!;
    expect(call[0]).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((call[1].headers as Record<string, string>).Authorization).toBe(`Bearer ${QKEY}`);
    const body = JSON.parse(call[1].body as string);
    expect(body.model).toBe("openai/gpt-oss-120b");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.max_completion_tokens).toBeGreaterThanOrEqual(2000);
    expect(body.reasoning_effort).toBe("low");
    expect(body.messages[0]).toEqual({ role: "system", content: "SYS" });
  });

  it("can be the primary provider via AI_PRIMARY", async () => {
    Object.assign(process.env, { GEMINI_API_KEY: GKEY, GROQ_API_KEY: QKEY, AI_PRIMARY: "groq" });
    const f = vi.fn(async () => groqOk("x"));
    setFetchForTests(f as unknown as typeof fetch);
    expect((await complete(REQ)).provider).toBe("groq");
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("retry and queue", () => {
  it("honours Retry-After from a 429", async () => {
    expect(parseRetryAfterMs({ get: (n) => (n === "retry-after" ? "2" : null) }, "")).toBe(2000);
    expect(parseRetryAfterMs(undefined, '{"error":{"details":[{"retryDelay":"12s"}]}}')).toBe(12000);
    expect(parseRetryAfterMs(undefined, "please retry in 3.5s")).toBe(3500);
    const waits: number[] = [];
    let n = 0;
    await withRetry(async () => { if (n++ < 1) throw new HttpError("slow down", 429, 2000); return 1; }, { retries: 2, baseMs: 100, sleep: async (ms) => void waits.push(ms) });
    expect(waits[0]).toBeGreaterThanOrEqual(2000);
    expect(waits[0]).toBeLessThan(2300);
  });

  it("backs off exponentially, gives up after the limit, and never retries a 400", async () => {
    const waits: number[] = [];
    let calls = 0;
    await expect(withRetry(async () => { calls++; throw new HttpError("x", 503); }, { retries: 3, baseMs: 1000, sleep: async (ms) => void waits.push(ms) })).rejects.toThrow();
    expect(calls).toBe(4);
    expect(waits.map((w) => Math.floor(w / 1000))).toEqual([1, 2, 4]);
    let c2 = 0;
    await expect(withRetry(async () => { c2++; throw new HttpError("bad", 400); }, { retries: 3, baseMs: 0 })).rejects.toThrow();
    expect(c2).toBe(1);
  });

  it("spaces request starts and limits concurrency per provider", async () => {
    process.env.GEMINI_MIN_INTERVAL_MS = "60";
    process.env.GEMINI_CONCURRENCY = "2";
    const starts: number[] = [];
    let active = 0;
    let peak = 0;
    await Promise.all([1, 2, 3, 4].map(() => schedule("gemini", async () => { starts.push(Date.now()); active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 40)); active--; })));
    expect(peak).toBeLessThanOrEqual(2);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(55);
  });
});

describe("secrets", () => {
  it("redacts every configured key from text", () => {
    Object.assign(process.env, { GEMINI_API_KEY: GKEY, GROQ_API_KEY: QKEY });
    const out = redact(`bad ${GKEY} and ${QKEY}`);
    expect(out).not.toContain(GKEY);
    expect(out).not.toContain(QKEY);
  });
});

describe("overloaded model cooldown", () => {
  it("skips a model that just failed, so later emails go straight to the working one", async () => {
    process.env.GEMINI_API_KEY = GKEY;
    const f = vi.fn(async (_u: string, init: RequestInit) => (JSON.parse(init.body as string).model === "gemini-3.8-flash" ? fail(503) : geminiOk("ok")));
    setFetchForTests(f as unknown as typeof fetch);
    await complete(REQ);
    const callsAfterFirst = f.mock.calls.length;
    const second = await complete(REQ);
    expect(second.model).toBe("gemini-3.5-flash-lite");
    expect(f.mock.calls.length - callsAfterFirst).toBe(1); // no more calls to the busy model
  });
});
