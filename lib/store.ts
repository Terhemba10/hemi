/** Small JSON-file store for things the user changes (drafts, settings, live AI results). */
import fs from "node:fs";
import path from "node:path";
import type { Analysis, DraftState, Settings } from "./types";

const DIR = path.join(process.cwd(), "data", "runtime");

function read<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(path.join(DIR, file), "utf8")) as T;
  } catch {
    return fallback;
  }
}
function write(file: string, value: unknown) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, file), JSON.stringify(value, null, 2));
}

export const DEFAULT_SETTINGS: Settings = {
  managerName: "Alex Morgan",
  agencyName: "Morgan Talent",
  signature: "Talent Manager, Morgan Talent",
};

export const getSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...read<Partial<Settings>>("settings.json", {}) });
export const saveSettings = (s: Settings) => write("settings.json", s);

export const getLiveAnalyses = (): Record<string, Analysis> => read("analyses.json", {});
export function saveLiveAnalysis(a: Analysis) {
  const all = getLiveAnalyses();
  all[a.emailId] = a;
  write("analyses.json", all);
}

export const getDrafts = (): Record<string, DraftState> => read("drafts.json", {});
export function saveDraft(d: DraftState) {
  const all = getDrafts();
  all[d.emailId] = d;
  write("drafts.json", all);
}

import type { Email } from "./types";

/** Emails the user pasted into the "Analyse a new email" box. */
export const getPasted = (): Email[] => Object.values(read<Record<string, Email>>("pasted.json", {})).map((e) => ({ ...e, pasted: true }));
export function savePasted(e: Email) {
  const all = read<Record<string, Email>>("pasted.json", {});
  all[e.id] = e;
  write("pasted.json", all);
}
