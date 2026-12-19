import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// The database is optional. Without DATABASE_URL the game still builds and
// runs, and progress is saved in the browser (localStorage) instead of
// Postgres. Set DATABASE_URL to enable server-side saves.
const databaseUrl = process.env.DATABASE_URL;

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

export const pool: Pool | null = databaseUrl
  ? (globalForDb.__arenaNextJsPostgresqlPool ??
    new Pool({
      connectionString: databaseUrl,
    }))
  : null;

if (pool && process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

export const db = pool ? drizzle(pool) : null;
