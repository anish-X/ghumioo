import "server-only";
import { createHmac } from "node:crypto";
import type { PoolClient } from "pg";
import { database } from "@/server/database/connection";
import { authKey } from "./protected-data";

function limitKey(operation: string, dimension: string, value: string) {
  return "auth-v1:" + createHmac("sha256", authKey("limits")).update(JSON.stringify([operation, dimension, value])).digest("hex");
}

export async function authLimitReached(operation: string, dimension: string, value: string, max: number, seconds: number) {
  const { rowCount } = await database().query(
    'SELECT 1 FROM "rateLimit" WHERE id = $1 AND count >= $2 AND "lastRequest" > $3',
    [limitKey(operation, dimension, value), max, Date.now() - seconds * 1000],
  );
  return rowCount === 1;
}

export async function allowAuthAttempt(operation: string, dimension: string, value: string, max: number, seconds: number, client?: PoolClient) {
  const key = limitKey(operation, dimension, value);
  const now = Date.now();
  const runner = client ?? database();
  const sql = `INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ($1, $1, 1, $2)
     ON CONFLICT (id) DO UPDATE SET
       count = CASE WHEN "rateLimit"."lastRequest" <= $3 THEN 1 ELSE "rateLimit".count + 1 END,
       "lastRequest" = CASE WHEN "rateLimit"."lastRequest" <= $3 THEN $2 ELSE "rateLimit"."lastRequest" END
     WHERE "rateLimit".count < $4 OR "rateLimit"."lastRequest" <= $3`;
  const params = [key, now, now - seconds * 1000, max];

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (client) await client.query("SAVEPOINT auth_rate_limit");
    try {
      const result = await runner.query(sql, params);
      if (client) await client.query("RELEASE SAVEPOINT auth_rate_limit");
      return result.rowCount === 1;
    } catch (error) {
      if (client) {
        await client.query("ROLLBACK TO SAVEPOINT auth_rate_limit");
        await client.query("RELEASE SAVEPOINT auth_rate_limit");
      }
      const pgCode = (error as { code?: string } | null)?.code;
      // "rateLimit" has both PRIMARY KEY (id) and UNIQUE (key) on identical values;
      // concurrent first inserts can raise 23505 on the secondary unique index.
      if (pgCode === "23505" && attempt === 0) continue;
      throw error;
    }
  }
  return false;
}
