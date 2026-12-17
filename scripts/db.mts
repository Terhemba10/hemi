/**
 * npm run db:migrate   applies db/migrations to DATABASE_URL (a Neon connection string)
 * npm run db:seed      loads the made-up data (saved sample results)
 * The connection string is read from .env.local or the environment and is never printed.
 */
import fs from "node:fs";
import { openNeon, runMigrations } from "../lib/db";
import { seed } from "../lib/seed";

for (const f of [".env.local", ".env"]) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const url = process.env.DATABASE_URL?.trim();
if (!url) {
  console.error("DATABASE_URL is not set (use your Neon connection string in .env.local).");
  process.exit(1);
}
const cmd = process.argv[2];
const db = await openNeon(url);
if (cmd === "migrate") console.log("applied:", (await runMigrations(db)).join(", ") || "nothing new");
else if (cmd === "seed") console.log("seeded", await seed(db), "saved results");
else {
  console.error("usage: db.mts migrate|seed");
  process.exit(1);
}
