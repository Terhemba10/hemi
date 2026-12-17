/**
 * AI providers: Gemini (default), Groq (optional fallback), Claude (optional).
 * Keys are read from the server environment only and never logged or returned.
 *
 * Docs checked (Dec 2026):
 *  - Gemini: Interactions API  POST /v1beta/interactions, header x-goog-api-key, body {model, input,
 *    system_instruction, generation_config{max_output_tokens, thinking_level}, response_format}. Text is in
 *    steps[type=model_output].content[type=text].text. gemini-3.8-flash is Stable.
 *  - Groq: OpenAI-compatible POST /openai/v1/chat/completions, Bearer auth, response_format json_object,
 *    max_completion_tokens, reasoning_effort low|medium|high for gpt-oss, Retry-After header on 429.
 */
import { HttpError, parseRetryAfterMs, withRetry } from "./retry";
import { schedule } from "./queue";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * A visitor's own Gemini key for ONE request. It lives only in this request's memory:
 * never stored, never logged, and the server's own keys are not used as a fallback when it is set.
 */
const userKeyStore = new AsyncLocalStorage<{ gemini: string }>();
export const withUserGeminiKey = <T,>(key: string | null | undefined, fn: () => Promise<T>): Promise<T> => (key ? userKeyStore.run({ gemini: key }, fn) : fn());
export const hasUserKey = () => !!userKeyStore.getStore()?.gemini;

export type ProviderId = "gemini" | "groq" | "claude";
export interface CompletionRequest {
  system: string;
  user: string;
  maxTokens: number;
  json: boolean;
  /** Set internally from a visitor's own key. Never stored or logged. */
  geminiKey?: string;
  /** Absolute time (ms) after which no more retries or waiting happen. Keeps serverless requests inside their time limit. */
  deadline?: number;
}
export interface Completion {
  text: string;
  provider: ProviderId;
  model: string;
  /** Problems met on the way (e.g. "Gemini gemini-3.8-flash: 503"), used for honest notes. */
  skipped: string[];
}

const env = (k: string) => (process.env[k] ?? "").trim();
const num = (k: string, d: number) => (env(k) && !Number.isNaN(+env(k)) ? +env(k) : d);

export const PROVIDER_LABEL: Record<ProviderId, string> = { gemini: "Gemini", groq: "Groq", claude: "Claude" };

export function modelsFor(id: ProviderId): string[] {
  if (id === "gemini") return [...new Set([env("GEMINI_MODEL") || "gemini-3.8-flash", env("GEMINI_FALLBACK_MODEL") || "gemini-3.5-flash-lite"])];
  if (id === "groq") return [env("GROQ_MODEL") || "openai/gpt-oss-120b"];
  return [env("HEMI_MODEL") || env("CLAUDE_MODEL") || "claude-sonnet-5-5"];
}

export function configuredProviders(): ProviderId[] {
  const all: ProviderId[] = [];
  if (env("GEMINI_API_KEY")) all.push("gemini");
  if (env("GROQ_API_KEY")) all.push("groq");
  if (env("ANTHROPIC_API_KEY")) all.push("claude");
  const first = env("AI_PRIMARY") as ProviderId;
  return all.includes(first) ? [first, ...all.filter((p) => p !== first)] : all;
}

const KEYS = ["GEMINI_API_KEY", "GROQ_API_KEY", "ANTHROPIC_API_KEY"];
/** Removes any key value from text before it can reach a log, a note or the browser. */
export function redact(text: string): string {
  let out = text;
  for (const k of KEYS) if (env(k).length > 6) out = out.split(env(k)).join("[key]");
  return out;
}

type FetchLike = typeof fetch;
let fetchImpl: FetchLike = (...a) => fetch(...a);
/** Tests replace fetch here. */
export function setFetchForTests(f: FetchLike | null) {
  fetchImpl = f ?? ((...a) => fetch(...a));
}

const timeoutSignal = (req: CompletionRequest) => (req.deadline ? AbortSignal.timeout(Math.max(1500, req.deadline - Date.now())) : undefined);

async function failure(res: Response, who: string): Promise<HttpError> {
  const body = await res.text().catch(() => "");
  let msg = body.slice(0, 200);
  try {
    const j = JSON.parse(body);
    msg = String(j?.error?.message ?? j?.error ?? msg).slice(0, 200);
  } catch {}
  return new HttpError(redact(`${who} HTTP ${res.status}: ${msg}`), res.status, parseRetryAfterMs(res.headers, body));
}

async function callGemini(req: CompletionRequest, model: string): Promise<string> {
  const body: Record<string, unknown> = {
    model,
    input: req.user,
    system_instruction: req.system,
    generation_config: { max_output_tokens: req.maxTokens, thinking_level: "low" },
  };
  if (req.json) body.response_format = { type: "text", mime_type: "application/json" };
  const res = await fetchImpl("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    signal: timeoutSignal(req),
    headers: { "x-goog-api-key": req.geminiKey ?? env("GEMINI_API_KEY"), "Content-Type": "application/json", "Api-Revision": "2026-05-20" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await failure(res, `Gemini ${model}`);
  const j = (await res.json()) as { status?: string; steps?: { type: string; content?: { type: string; text?: string }[] }[] };
  if (j.status && j.status !== "completed") throw new HttpError(`Gemini ${model}: response ${j.status} (output limit reached?)`, 422);
  const text = (j.steps ?? []).filter((s) => s.type === "model_output").flatMap((s) => s.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
  if (!text.trim()) throw new HttpError(`Gemini ${model}: empty answer`, 502);
  return text;
}

async function callGroq(req: CompletionRequest, model: string): Promise<string> {
  const body: Record<string, unknown> = {
    model,
    messages: [{ role: "system", content: req.system }, { role: "user", content: req.user }],
    max_completion_tokens: Math.max(req.maxTokens, 2000), // reasoning tokens count toward the limit
    reasoning_effort: "low",
  };
  if (req.json) body.response_format = { type: "json_object" };
  const res = await fetchImpl("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    signal: timeoutSignal(req),
    headers: { Authorization: `Bearer ${env("GROQ_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await failure(res, `Groq ${model}`);
  const j = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
  const text = j.choices?.[0]?.message?.content ?? "";
  if (!text.trim()) throw new HttpError(`Groq ${model}: empty answer`, 502);
  return text;
}

async function callClaude(req: CompletionRequest, model: string): Promise<string> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  try {
    const res = await new Anthropic({ apiKey: env("ANTHROPIC_API_KEY") }).messages.create({
      model,
      max_tokens: req.maxTokens,
      system: req.system,
      messages: [{ role: "user", content: req.user }],
    });
    return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  } catch (e) {
    const status = (e as { status?: number }).status;
    throw new HttpError(redact(`Claude ${model}: ${(e as Error).message}`.slice(0, 220)), typeof status === "number" ? status : 500);
  }
}

const CALLERS = { gemini: callGemini, groq: callGroq, claude: callClaude } as const;

/** Models that just failed with an overload/rate error are skipped for a while, so one busy model does not slow every email. */
const cooldown = new Map<string, number>();
export const resetCooldowns = () => cooldown.clear();

/** Tries the provider's models in order (each with retries). */
async function runProvider(id: ProviderId, req: CompletionRequest, skipped: string[]): Promise<Completion> {
  return schedule(id, async () => {
    let lastErr: unknown;
    const all = modelsFor(id);
    const fresh = all.filter((m) => (cooldown.get(`${id}:${m}`) ?? 0) < Date.now());
    for (const model of fresh.length ? fresh : all) {
      if (req.deadline && Date.now() >= req.deadline) break;
      try {
        const text = await withRetry(() => CALLERS[id](req, model), {
          retries: num("AI_MAX_RETRIES", 2),
          baseMs: num("AI_RETRY_BASE_MS", 2000),
          maxMs: 45_000,
          giveUpAt: req.deadline,
          onRetry: (n, e, wait) => skipped.push(`${PROVIDER_LABEL[id]} ${model}: retry ${n} after ${redact((e as Error).message).slice(0, 80)} (waited ${Math.round(wait / 1000)}s)`),
        });
        return { text, provider: id, model, skipped };
      } catch (err) {
        lastErr = err;
        if (all.length > 1 && (err instanceof HttpError ? err.status === 429 || err.status >= 500 : false)) cooldown.set(`${id}:${model}`, Date.now() + num("AI_COOLDOWN_MS", 90_000));
        skipped.push(redact(`${PROVIDER_LABEL[id]} ${model} failed: ${(err as Error).message}`).slice(0, 220));
        if (err instanceof HttpError && (err.status === 401 || err.status === 403)) break; // key problem, other models won't help
      }
    }
    throw lastErr;
  });
}

/** Default provider first, then fallbacks. Throws only if every configured provider fails. */
export async function complete(input: CompletionRequest): Promise<Completion> {
  // read the visitor's key NOW, in the request that owns it (the queue may run this later in another context)
  const userKey = userKeyStore.getStore()?.gemini;
  const deadlineMs = num("AI_DEADLINE_MS", 25_000);
  const req: CompletionRequest = { ...input, ...(userKey ? { geminiKey: userKey } : {}), deadline: input.deadline ?? Date.now() + deadlineMs };
  const scrub = (t: string) => (userKey ? t.split(userKey).join("[key]") : t);
  const chain: ProviderId[] = userKey ? ["gemini"] : configuredProviders();
  if (!chain.length) throw new Error("No AI provider key is set.");
  const skipped: string[] = [];
  for (const id of chain) {
    try {
      const done = await runProvider(id, req, skipped);
      return { ...done, skipped: done.skipped.map(scrub) };
    } catch {
      /* try next provider */
    }
  }
  throw new Error(scrub(skipped.slice(-3).join(" | ")) || "All AI providers failed.");
}
