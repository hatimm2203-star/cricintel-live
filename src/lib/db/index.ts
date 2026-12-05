import { Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

let _pool: Pool | null = null;
let _db: NeonDatabase<typeof schema> | null = null;

/**
 * Lazily initializes the Neon Serverless PostgreSQL Pool and Drizzle instance.
 * Using Pool (WebSocket driver) enables multi-statement ACID transactions (BEGIN ... COMMIT).
 */
export function getDb(): NeonDatabase<typeof schema> {
  if (!_db) {
    const connectionString = process.env.DATABASE_URL?.trim();
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is not set");
    }
    _pool = new Pool({ connectionString });
    _db = drizzle(_pool, { schema });
  }
  return _db;
}

export function getPool(): Pool {
  if (!_pool) {
    getDb();
  }
  return _pool!;
}
