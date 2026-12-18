/**
 * THE ONLY MODULE THAT LOADS EMAIL / CREATOR / BRAND DATA.
 *
 * Everything else in Hemi calls these functions. To switch to an official
 * starter kit (or a real mailbox), change the loaders below and nothing else.
 */
import fs from "node:fs";
import path from "node:path";
import type { Analysis, Brand, Creator, Email } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8")) as T;
}

const cache: { emails?: Email[]; creators?: Creator[]; brands?: Brand[]; saved?: Analysis[] } = {};

export function getEmails(): Email[] {
  return (cache.emails ??= readJson<Email[]>("emails.json"));
}
export function getCreators(): Creator[] {
  return (cache.creators ??= readJson<Creator[]>("creators.json"));
}
export function getBrands(): Brand[] {
  return (cache.brands ??= readJson<Brand[]>("brands.json"));
}
export function getEmail(id: string): Email | undefined {
  return getEmails().find((e) => e.id === id);
}
export function getCreator(id: string): Creator | undefined {
  return getCreators().find((c) => c.id === id);
}

/** Saved sample results used by demo mode (written by `npm run demo:generate`). */
export function getSavedDemoAnalyses(): Analysis[] {
  if (cache.saved) return cache.saved;
  try {
    cache.saved = readJson<Analysis[]>("demo-results.json");
  } catch {
    cache.saved = [];
  }
  return cache.saved;
}

/**
 * "Now" for waiting-time maths. The sample data uses a fixed pretend clock so
 * the demo looks the same every day. A real mailbox loader should return new Date().
 */
export function getNow(): Date {
  try {
    const meta = readJson<{ source: string; referenceNow?: string }>("meta.json");
    if (meta.source === "sample" && meta.referenceNow) return new Date(meta.referenceNow);
  } catch {
    /* fall through */
  }
  return new Date();
}

export function dataSourceLabel(): string {
  try {
    return readJson<{ source: string }>("meta.json").source === "sample" ? "Made-up sample data" : "Custom data";
  } catch {
    return "Unknown";
  }
}

import { GMAIL_NOT_ANALYSED, NOT_ANALYSED, analyzeOffline, analyzeUnjudged, hasApiKey } from "./pipeline";
import { getAnalyses, getPasted, getProfile, getSettings, selfCreator } from "./store";
import { DEFAULT_SETTINGS } from "./settings-default";
import { isUser, type Viewer } from "./viewer";

export interface Row {
  email: Email;
  creator: Creator;
  analysis: Analysis | null;
}

/** Sample emails use the fixed pretend clock; the user's own emails use the real time. */
export const nowFor = (e: Email) => (e.pasted && !e.sample ? new Date() : getNow());

/**
 * Everything the UI needs for one viewer.
 * - Demo: the 25 sample emails with their saved results (kept in code, nothing is stored).
 * - Signed-in user: ONLY their own emails. Samples appear only if they pressed "Load sample emails".
 */
export async function getRows(v: Viewer): Promise<Row[]> {
  if (!isUser(v)) {
    const saved = new Map(getSavedDemoAnalyses().map((a) => [a.emailId, a]));
    const brands = getBrands();
    const settings = DEFAULT_SETTINGS;
    return getEmails().map((email) => {
      const creator = getCreator(email.creatorId)!;
      return { email, creator, analysis: saved.get(email.id) ?? analyzeOffline(email, creator, brands, settings, getNow()) };
    });
  }
  const [analyses, own, settings, profile] = await Promise.all([getAnalyses(v), getPasted(v), getSettings(v), getProfile(v)]);
  const brands = getBrands();
  const me = profile ? selfCreator(profile) : null;
  return own.map((email) => {
    const creator = (email.sample ? getCreator(email.creatorId) : null) ?? me!;
    const analysis = analyses[email.id] ?? (email.sample ? analyzeOffline(email, creator, brands, settings, getNow()) : analyzeUnjudged(email, creator, brands, nowFor(email), undefined, email.source === "gmail" ? GMAIL_NOT_ANALYSED : hasApiKey() ? NOT_ANALYSED : undefined));
    return { email, creator, analysis };
  });
}
