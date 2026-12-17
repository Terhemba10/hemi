import "server-only";
import { complete, type Completion } from "./providers";
import { CLASSIFY_SYSTEM, DRAFT_SYSTEM, classifyUser, draftUser } from "./prompts";
import { parseClassification, type ParsedClassification } from "./parse";
import type { Creator, Deal, Email, ScamSign, Settings } from "./types";

export type AIMeta = Pick<Completion, "provider" | "model" | "skipped">;

/** Server-only. Keys come from .env.local and never reach the browser. */
export async function classifyWithAI(email: Email, creator: Creator, checks: ScamSign[]): Promise<{ parsed: ParsedClassification; meta: AIMeta }> {
  const c = await complete({ system: CLASSIFY_SYSTEM, user: classifyUser(email, creator, checks), maxTokens: 2000, json: true });
  return { parsed: parseClassification(c.text), meta: { provider: c.provider, model: c.model, skipped: c.skipped } };
}

export async function draftWithAI(opts: { email: Email; creator: Creator; deal: Deal; settings: Settings }): Promise<{ text: string; meta: AIMeta }> {
  const c = await complete({ system: DRAFT_SYSTEM, user: draftUser(opts.email, opts.creator, opts.deal, opts.settings), maxTokens: 1200, json: false });
  return { text: c.text.trim(), meta: { provider: c.provider, model: c.model, skipped: c.skipped } };
}
