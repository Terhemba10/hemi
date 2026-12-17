/** Seeds the made-up data: the saved (offline-rules) results for the 25 sample emails. Safe to run many times. */
import fs from "node:fs";
import path from "node:path";
import type { Db } from "./db";
import type { Analysis } from "./types";

export async function seed(db: Db, dataDir = path.join(process.cwd(), "data")): Promise<number> {
  const saved = JSON.parse(fs.readFileSync(path.join(/*turbopackIgnore: true*/ dataDir, "demo-results.json"), "utf8")) as Analysis[];
  for (const a of saved) {
    await db.query(
      `INSERT INTO analyses (scope, email_id, kind, data) VALUES ('shared', $1, 'saved', $2::jsonb)
       ON CONFLICT (scope, email_id, kind) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      [a.emailId, JSON.stringify(a)],
    );
  }
  return saved.length;
}
