import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { complete, type Completion } from "./providers";
import { makeRedactor, type Redactor } from "./pii";
import { CLASSIFY_SYSTEM, classifyUser } from "./prompts";
import { parseClassification, type ParsedClassification } from "./parse";
import type { Creator, Email, ScamSign, } from "./types";

/** Free mode: personal data is replaced before text goes to Gemini and put back in the answer. */
const policy = new AsyncLocalStorage<{ redactor: Redactor }>();
export const withPrivacyFilter = <T,>(on: boolean, fn: () => Promise<T>): Promise<T> => (on ? policy.run({ redactor: makeRedactor() }, fn) : fn());

function scrubEmail(e: Email, r: Redactor): Email {
  return { ...e, subject: r.redact(e.subject), body: r.redact(e.body), replyTo: e.replyTo ? r.redact(e.replyTo) : e.replyTo, from: { name: r.redact(e.from.name), address: r.redact(e.from.address) }, attachments: e.attachments.map((a) => r.redact(a)) };
}

export type AIMeta = Pick<Completion, "provider" | "model" | "skipped">;

/** Server-only. Keys come from .env.local and never reach the browser. */
export async function classifyWithAI(email: Email, creator: Creator, checks: ScamSign[]): Promise<{ parsed: ParsedClassification; meta: AIMeta }> {
  const r = policy.getStore()?.redactor;
  const c = await complete({ system: CLASSIFY_SYSTEM, user: classifyUser(r ? scrubEmail(email, r) : email, creator, checks.map((k) => (r ? { ...k, evidence: r.redact(k.evidence) } : k))), maxTokens: 2000, json: true });
  return { parsed: parseClassification(r ? r.restoreJson(c.text) : c.text), meta: { provider: c.provider, model: c.model, skipped: c.skipped } };
}

