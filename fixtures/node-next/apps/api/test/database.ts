import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";

/** A schema of its own for one test file: node:test runs the files side by side. */
export async function testDatabase(schema: string) {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL is not set");
  const setup = new pg.Client({ connectionString });
  await setup.connect();
  await setup.query(`CREATE SCHEMA ${pg.escapeIdentifier(schema)}`);
  await setup.end();
  const pool = new pg.Pool({ connectionString, options: `-c search_path=${schema}`, max: 10 });
  const folder = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(folder).sort()) await pool.query(readFileSync(new URL(file, folder), "utf8"));
  return pool;
}
