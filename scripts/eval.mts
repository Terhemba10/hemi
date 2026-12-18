/** Re-runs the 15 evaluation emails on live AI and rewrites data/eval-results.json. Expected answers are only read. `npm run eval` */
import fs from "node:fs";
import { getBrands, getCreator, getNow } from "../lib/data";
import { analyzeLive } from "../lib/pipeline";
import { DEFAULT_SETTINGS } from "../lib/settings-default";

process.loadEnvFile(".env.local");
const read = (f: string) => JSON.parse(fs.readFileSync(`data/${f}.json`, "utf8"));
const emails = read("eval-emails");
const previous = read("eval-results");
const results = [];
for (const was of previous.results) {
  const email = emails.find((e: { id: string }) => e.id === was.id);
  let a = await analyzeLive(email, getCreator(email.creatorId)!, getBrands(), DEFAULT_SETTINGS, getNow());
  for (let i = 0; a.source !== "live" && i < 5; i++) { // the free tier allows only a few calls a minute
    await new Promise((r) => setTimeout(r, 65_000));
    a = await analyzeLive(email, getCreator(email.creatorId)!, getBrands(), DEFAULT_SETTINGS, getNow());
  }
  if (a.source !== "live") throw new Error(`${was.id}: the AI did not answer; nothing was written`);
  const correct = was.acceptable.includes(a.label);
  results.push({ id: was.id, expected: was.expected, acceptable: was.acceptable, got: a.label, correct, confidence: a.confidence, provider: a.provider, model: a.model, reason: a.reason,
    deal: Object.fromEntries(Object.entries(a.deal).map(([k, v]) => [k, v.value])), injections: a.injections?.length ?? 0, draft: !!a.draft });
  console.log(was.id, correct ? "ok   " : "WRONG", a.label, "|", a.model, "| deadline:", a.deal.deadline.value);
}
// the first, truly blind run is kept as history
const blind = previous.blind ?? { ranAt: previous.ranAt, labelScore: previous.labelScore };
const labelScore = `${results.filter((r) => r.correct).length}/${results.length}`;
fs.writeFileSync("data/eval-results.json", JSON.stringify({ ranAt: new Date().toISOString().slice(0, 10), labelScore, blind, results }, null, 2) + "\n");
console.log("score", labelScore, "(first blind run:", blind.labelScore + ")");
