/** Runs the real offline pipeline over every sample email and saves data/demo-results.json. */
import fs from "node:fs";
import path from "node:path";
import { analyzeOffline } from "../lib/pipeline";
import { DEFAULT_SETTINGS } from "../lib/settings-default";
import { getBrands, getCreator, getEmails, getNow } from "../lib/data";

const now = getNow();
const results = getEmails().map((e) => analyzeOffline(e, getCreator(e.creatorId)!, getBrands(), DEFAULT_SETTINGS, now, "demo-saved"));
fs.writeFileSync(path.join(process.cwd(), "data", "demo-results.json"), JSON.stringify(results, null, 2) + "\n");
const counts: Record<string, number> = {};
for (const r of results) counts[r.label] = (counts[r.label] ?? 0) + 1;
console.log("Saved", results.length, "results", counts);
for (const r of results) console.log(r.emailId, r.label.padEnd(9), String(r.confidence).padStart(3), "|", r.reason.slice(0, 90));
