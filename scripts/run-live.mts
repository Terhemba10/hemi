/**
 * Runs emails through the real AI providers (uses .env.local) with the app's own queue, retries and cache,
 * then compares each live result with the offline demo result. Never prints keys.
 *
 *   npm run live:samples            (the 25 sample emails)
 *   npm run live:samples -- data/new-emails.json   (any file shaped like emails.json)
 */
import fs from "node:fs";
import path from "node:path";
import { getAllEmails, getBrands, getCreator, getNow, getSavedDemoAnalyses } from "../lib/data";
import { analyzeOffline } from "../lib/pipeline";
import { getSettings } from "../lib/store";
import { startJob, jobStatus } from "../lib/jobs";
import { getLiveAnalyses } from "../lib/store";
import { DEAL_FIELDS, type Email } from "../lib/types";

try {
  process.loadEnvFile(".env.local");
} catch {
  console.error("No .env.local found.");
  process.exit(1);
}

const file = process.argv[2];
const emails: Email[] = file ? JSON.parse(fs.readFileSync(file, "utf8")) : getAllEmails().filter((e) => !e.id.startsWith("p-"));
const t0 = Date.now();
startJob(emails);
let last = -1;
while (jobStatus().running) {
  await new Promise((r) => setTimeout(r, 1000));
  const s = jobStatus();
  if (s.done !== last) {
    last = s.done;
    console.error(`  ${s.done}/${s.total} done, ${s.failed} failed (${Math.round((Date.now() - t0) / 1000)}s)`);
  }
}
const s = jobStatus();
console.error("errors:", s.errors);

const live = getLiveAnalyses();
const demo = new Map(getSavedDemoAnalyses().map((a) => [a.emailId, a]));
const rows = emails.map((e) => {
  const l = live[e.id];
  const d = demo.get(e.id) ?? analyzeOffline(e, getCreator(e.creatorId)!, getBrands(), getSettings(), getNow());
  const diffs: string[] = [];
  if (l && d) {
    if (l.label !== d.label) diffs.push(`LABEL ${d.label} -> ${l.label}`);
    for (const k of DEAL_FIELDS) if ((l.deal[k].value ?? null) !== (d.deal[k].value ?? null)) diffs.push(`${k}: [${d.deal[k].value ?? "-"}] -> [${l.deal[k].value ?? "-"}]`);
    if (!!l.draft !== !!d.draft) diffs.push(`draft: demo ${d.draft ? "yes" : "no"}, live ${l.draft ? "yes" : "no"}`);
  }
  return { id: e.id, creator: getCreator(e.creatorId)?.id, subject: e.subject, demo: d?.label, live: l?.label, conf: l?.confidence, model: l ? `${l.provider}/${l.model}` : "NOT ANALYSED", reason: l?.reason, notes: l?.notes, diffs, deal: l?.deal, draft: l?.draft };
});
fs.mkdirSync("data/runtime", { recursive: true });
const out = path.join("data", "runtime", file ? "live-report-new.json" : "live-report-samples.json");
fs.writeFileSync(out, JSON.stringify(rows, null, 2));
for (const r of rows) console.log(`${r.id} demo=${(r.demo ?? "-").padEnd(9)} live=${(r.live ?? "-").padEnd(9)} ${String(r.conf ?? "").padStart(3)} ${r.model} ${r.diffs.length ? "| " + r.diffs.join(" ; ") : ""}`);
console.log("wrote", out);
