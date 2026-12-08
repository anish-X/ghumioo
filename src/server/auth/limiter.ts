import "server-only";
import { createHmac } from "node:crypto";
import type { PoolClient } from "pg";
import { database } from "@/server/database/connection";
import { authKey } from "./protected-data";

export async function allowAuthAttempt(operation: string, dimension: string, value: string, max: number, seconds: number, client?: PoolClient) {
  const key = "auth-v1:" + createHmac("sha256", authKey("limits")).update(JSON.stringify([operation, dimension, value])).digest("hex");
  const now = Date.now();
  const result = await (client ?? database()).query(
    `INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ($1, $1, 1, $2)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN "rateLimit"."lastRequest" <= $3 THEN 1 ELSE "rateLimit".count + 1 END,
       "lastRequest" = CASE WHEN "rateLimit"."lastRequest" <= $3 THEN $2 ELSE "rateLimit"."lastRequest" END
     WHERE "rateLimit".count < $4 OR "rateLimit"."lastRequest" <= $3`,
    [key, now, now - seconds * 1000, max],
  );
  return result.rowCount === 1;
}
