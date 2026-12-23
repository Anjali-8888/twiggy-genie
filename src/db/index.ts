import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

// Both Neon (live) and PGlite (tests) fit this type.
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export function connect(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is missing. Copy .env.example to .env and fill it in.");
  const pool = new Pool({ connectionString: url });
  return { db: drizzle(pool, { schema }), close: () => pool.end() };
}

let shared: Db | undefined;

/** One connection pool, opened on first use and shared by all requests. */
export function getDb(): Db {
  return (shared ??= connect().db);
}
