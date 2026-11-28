import pg from "pg";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { config, ROOT } from "./config.ts";

let pool: pg.Pool | null = null;

function getPool() {
  if (!pool) pool = new pg.Pool({ connectionString: config.databaseUrl(), max: 5 });
  return pool;
}

export async function q<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await getPool().query(text, params);
  return res.rows as T[];
}

/** Applies migrations/*.sql in order, once each. Additive-only by convention. */
export async function migrate() {
  const client = await getPool().connect();
  try {
    await client.query("select pg_advisory_lock(7242001)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())"
    );
    const done = new Set((await client.query("select name from schema_migrations")).rows.map((r) => r.name));
    const dir = join(ROOT, "migrations");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(file)) continue;
      await client.query("begin");
      try {
        await client.query(readFileSync(join(dir, file), "utf8"));
        await client.query("insert into schema_migrations(name) values ($1)", [file]);
        await client.query("commit");
        console.log(`migrated ${file}`);
      } catch (e) {
        await client.query("rollback");
        throw e;
      }
    }
  } finally {
    await client.query("select pg_advisory_unlock(7242001)").catch(() => {});
    client.release();
  }
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const rows = await q<{ value: T }>("select value from settings where key = $1", [key]);
  return rows[0]?.value ?? fallback;
}

export async function setSetting(key: string, value: unknown) {
  await q(
    "insert into settings(key, value, updated_at) values ($1, $2, now()) on conflict (key) do update set value = excluded.value, updated_at = now()",
    [key, JSON.stringify(value)]
  );
}

export async function closeDb() {
  await pool?.end();
  pool = null;
}
