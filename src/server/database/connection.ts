import "server-only";
import { Pool, type PoolClient } from "pg";
import { foundationConfig } from "./environment";

let pool: Pool | undefined;

export function database() {
  const settings = foundationConfig();
  if (!settings) throw new Error("Marketplace database is not configured.");
  return pool ??= new Pool({
    connectionString: settings.database.href,
    max: settings.vercel ? 3 : 8,
    connectionTimeoutMillis: 5_000,
    ...(settings.vercel ? {
      // Transaction poolers may reject startup options. Set timeouts on the runtime role.
      idleTimeoutMillis: 5_000,
      enableChannelBinding: true,
    } : {
      statement_timeout: 10_000,
      idle_in_transaction_session_timeout: 15_000,
      options: "-c timezone=UTC",
    }),
  }).on("error", () => console.error("Marketplace database connection lost."));
}

export async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await database().connect();
  let destroy = false;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      destroy = true;
    }
    throw error;
  } finally {
    client.release(destroy);
  }
}
