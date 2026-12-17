/**
 * One tiny database interface. Production uses Neon Postgres over HTTP (@neondatabase/serverless).
 * With no DATABASE_URL (local development and tests) it uses PGlite, an in-process Postgres,
 * with the same migrations and seed, so the SQL that runs locally is the SQL that runs in production.
 */
import fs from "node:fs";
import path from "node:path";

export interface Db {
  query<T = Record<string, any>>(text: string, params?: unknown[]): Promise<T[]>;
}

/** Splits a migration file into single statements (the Neon HTTP API runs one statement per call). */
export function splitSql(sql: string): string[] {
  return sql.split(/;\s*(?:\r?\n|$)/).map((s) => s.replace(/^\s*--.*$/gm, "").trim()).filter(Boolean);
}

export async function runMigrations(db: Db, dir = path.join(process.cwd(), "db", "migrations")): Promise<string[]> {
  await db.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const done = new Set((await db.query<{ name: string }>("SELECT name FROM schema_migrations")).map((r) => r.name));
  const applied: string[] = [];
  for (const f of fs.readdirSync(/*turbopackIgnore: true*/ dir).filter((x) => x.endsWith(".sql")).sort()) {
    if (done.has(f)) continue;
    for (const stmt of splitSql(fs.readFileSync(path.join(/*turbopackIgnore: true*/ dir, f), "utf8"))) await db.query(stmt);
    await db.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]);
    applied.push(f);
  }
  return applied;
}

export async function openNeon(url: string): Promise<Db> {
  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(url);
  return { query: async (text, params = []) => (await sql.query(text, params as any[])) as any[] };
}

export async function openLocal(dataDir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = dataDir ? new PGlite(dataDir) : new PGlite();
  await pg.waitReady;
  return { query: async (text, params = []) => (await pg.query(text, params as any[])).rows as any[] };
}

const g = globalThis as unknown as { __hemiDb?: Promise<Db> };

/** The shared connection. Local (PGlite) is migrated and seeded automatically; Neon is migrated with `npm run db:migrate`. */
export function db(): Promise<Db> {
  return (g.__hemiDb ??= (async () => {
    const url = process.env.DATABASE_URL?.trim();
    if (url) return openNeon(url);
    if (process.env.NODE_ENV === "production" && process.env.HEMI_ALLOW_LOCAL_DB !== "1")
      throw new Error("DATABASE_URL is not set. Add a Neon connection string in the project's environment variables.");
    const local = await openLocal(process.env.PGLITE_DIR || undefined);
    await runMigrations(local);
    const { seed } = await import("./seed");
    await seed(local);
    return local;
  })());
}

/** For tests: forget the shared connection. */
export function resetDbForTests() {
  g.__hemiDb = undefined;
}
