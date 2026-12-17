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

let cache: { emails?: Email[]; creators?: Creator[]; brands?: Brand[]; saved?: Analysis[] } = {};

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

import { analyzeOffline, analyzeUnjudged, hasApiKey } from "./pipeline";
import { getLiveAnalyses, getPasted, getSettings } from "./store";

export interface Row {
  email: Email;
  creator: Creator;
  analysis: Analysis | null;
}

/**
 * Everything the UI needs, in one call.
 * - With an API key: results come from live Claude analyses (cached in data/runtime).
 * - Without a key (demo mode): results come from the saved sample results.
 */
export function getRows(): Row[] {
  const live = getLiveAnalyses();
  const saved = new Map(getSavedDemoAnalyses().map((a) => [a.emailId, a]));
  const settings = getSettings();
  const brands = getBrands();
  const now = getNow();
  return [...getEmails(), ...getPasted()].map((email) => {
    const creator = getCreator(email.creatorId)!;
    let analysis: Analysis | null = live[email.id] ?? null;
    if (!analysis && !hasApiKey())
      analysis = email.pasted ? analyzeUnjudged(email, creator, brands, now) : (saved.get(email.id) ?? analyzeOffline(email, creator, brands, settings, now));
    return { email, creator, analysis };
  });
}

/** Sample emails plus any the user pasted in. */
export const getAllEmails = (): Email[] => [...getEmails(), ...getPasted()];
