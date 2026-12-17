/** Background batch analysis. Lives in server memory; the UI polls its progress. */
import { getBrands, getCreator } from "./data";
import { analyzeLive } from "./pipeline";
import { getLiveAnalyses, getSettings, saveLiveAnalysis } from "./store";
import { getNow } from "./data";
import type { Email } from "./types";

export interface JobState {
  running: boolean;
  total: number;
  done: number;
  failed: number;
  errors: string[];
}
const g = globalThis as unknown as { __hemiJob?: JobState };
const job = (): JobState => (g.__hemiJob ??= { running: false, total: 0, done: 0, failed: 0, errors: [] });
export const jobStatus = (): JobState => ({ ...job(), errors: [...job().errors] });

/** Analyses each email once. Results with a real AI answer are cached, so nothing is analysed twice. */
export function startJob(emails: Email[], force = false): JobState {
  const j = job();
  if (j.running) return jobStatus();
  const cache = getLiveAnalyses();
  const todo = emails.filter((e) => force || !cache[e.id]);
  Object.assign(j, { running: todo.length > 0, total: todo.length, done: 0, failed: 0, errors: [] });
  if (!todo.length) return jobStatus();
  const settings = getSettings();
  const brands = getBrands();
  const now = getNow();
  const queue = [...todo];
  const worker = async () => {
    for (let e = queue.shift(); e; e = queue.shift()) {
      try {
        const a = await analyzeLive(e, getCreator(e.creatorId)!, brands, settings, now);
        if (a.source === "live") saveLiveAnalysis(a);
        else {
          j.failed++;
          j.errors.push(`${e.id}: ${(a.notes.find((n) => n.startsWith("The AI call failed")) ?? "AI unavailable").slice(0, 200)}`);
        }
      } catch (err) {
        j.failed++;
        j.errors.push(`${e.id}: ${(err as Error).message.slice(0, 200)}`);
      }
      j.done++;
    }
  };
  Promise.all([worker(), worker(), worker()]).finally(() => {
    j.running = false;
  });
  return jobStatus();
}
