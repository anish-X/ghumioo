import "server-only";
import { DatabaseError, Pool, type PoolClient } from "pg";
import { foundationConfig } from "./environment";
import { hostedWorkerSimulationPool } from "./hosted-worker-simulation";

const processState = globalThis as typeof globalThis & { ghumiooDatabasePool?: Pool };

function databaseFailure(error: unknown) {
  if (error instanceof DatabaseError && error.code && /^[0-9A-Z]{5}$/.test(error.code)) return error.code;
  if (error instanceof Error) {
    // pg and pg-pool use plain Error for these failures in the pinned versions.
    if (error.message === "Query read timeout") return "client_read_timeout";
    if (error.message === "timeout exceeded when trying to connect") return "pool_wait_timeout";
    if (error.message === "Connection terminated due to connection timeout") return "connection_timeout";
  }
  return "connection_or_driver_error";
}

export class UnknownCommitOutcomeError extends Error {
  constructor() {
    super("The database did not confirm the outcome of the transaction.");
    this.name = "UnknownCommitOutcomeError";
  }
}

function commitWasRejected(error: unknown) {
  if (!(error instanceof DatabaseError) || error.severity !== "ERROR") return false;
  const code = error.code ?? "";
  return code.startsWith("23") || code === "40001" || code === "40P01" || code === "55P03" || code === "57014";
}

export function database() {
  const simulation = hostedWorkerSimulationPool();
  if (simulation) return simulation;
  const settings = foundationConfig();
  if (!settings) throw new Error("Marketplace database is not configured.");
  return processState.ghumiooDatabasePool ??= new Pool({
    connectionString: settings.database.href,
    max: settings.vercel ? 3 : 8,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: settings.vercel ? 5_000 : 10_000,
    // pg reports this client-side timeout without cancelling the server query.
    query_timeout: 20_000,
    ...(settings.vercel ? {
      // Role defaults also cover standalone statements over a transaction pooler.
      enableChannelBinding: true,
    } : {
      statement_timeout: 10_000,
      idle_in_transaction_session_timeout: 15_000,
      options: "-c timezone=UTC",
    }),
  }).on("error", (error: unknown) => {
    console.warn("Marketplace idle database connection lost.", { code: databaseFailure(error) });
  });
}

export async function transaction<T>(work: (client: PoolClient, assertConnectionCurrent: () => void) => Promise<T>) {
  const pool = database();
  const queuedAt = performance.now();
  let client: PoolClient;
  try {
    client = await pool.connect();
  } catch (error) {
    console.warn("Marketplace database acquisition failed.", {
      code: databaseFailure(error), durationMs: Math.round(performance.now() - queuedAt), waiting: pool.waitingCount,
    });
    throw error;
  }
  const startedAt = performance.now();
  if (startedAt - queuedAt >= 500) {
    console.warn("Marketplace database acquisition was slow.", { durationMs: Math.round(startedAt - queuedAt) });
  }
  let disconnected = false;
  const onError = () => { disconnected = true; };
  const assertConnectionCurrent = () => {
    if (disconnected) throw new Error("The database connection was interrupted before commit.");
  };
  client.on("error", onError);
  client.on("end", onError);
  let stage: "begin" | "work" | "commit" | "done" = "begin";
  let destroy = false;
  try {
    await client.query(`BEGIN;
      SET LOCAL statement_timeout = '10s';
      SET LOCAL lock_timeout = '5s';
      SET LOCAL idle_in_transaction_session_timeout = '15s'`);
    stage = "work";
    const result = await work(client, assertConnectionCurrent);
    assertConnectionCurrent();
    stage = "commit";
    const committed = await client.query("COMMIT");
    stage = "done";
    if (committed.command !== "COMMIT") throw new Error("The database rolled back the transaction.");
    return result;
  } catch (error) {
    const code = databaseFailure(error);
    const unknownCommit = stage === "commit" && !commitWasRejected(error);
    destroy = disconnected || stage === "begin" || unknownCommit || code === "client_read_timeout";
    if (stage === "work" || (stage === "commit" && !unknownCommit)) {
      if (!destroy) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          destroy = true;
          console.warn("Marketplace database rollback failed.", { code: databaseFailure(rollbackError) });
        }
      }
    }
    if (unknownCommit) {
      console.error("Marketplace database commit outcome unknown.", { code });
      throw new UnknownCommitOutcomeError();
    }
    if (destroy || error instanceof DatabaseError || stage === "done") {
      console.warn("Marketplace database transaction failed.", { stage, code });
    }
    throw error;
  } finally {
    client.removeListener("error", onError);
    client.removeListener("end", onError);
    client.release(destroy || disconnected);
    const durationMs = Math.round(performance.now() - startedAt);
    if (durationMs >= 2_000) console.warn("Marketplace database transaction was slow.", { durationMs });
  }
}
