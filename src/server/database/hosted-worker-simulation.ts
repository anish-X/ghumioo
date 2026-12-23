import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, timingSafeEqual } from "node:crypto";
import { Pool } from "pg";
import { toursPilotExternalDeliveryClosed } from "@/features/notifications/policy";
import { foundationConfig } from "./environment";

const scope = new AsyncLocalStorage<Pool>();
const maxInvocations = 36;
const maxConcurrent = 2;
const invocationLeaseSeconds = 60;
const stagingOrigin = "https://staging.ghumioo.com";
const testDatabase = /^ghumioo_2c1_[a-f0-9]{12}_test$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
let rehearsalPool: Pool | undefined;

export function hostedWorkerSimulationPool() {
  return scope.getStore();
}

export function authorizeHostedWorkerRequest(request: Request, env: NodeJS.ProcessEnv = process.env, now = Date.now()) {
  const expiry = Number(env.GHUMIOO_STAGING_REHEARSAL_EXPIRES_MS);
  const fingerprint = env.GHUMIOO_STAGING_REHEARSAL_BEARER_SHA256;
  const name = env.GHUMIOO_STAGING_REHEARSAL_DATABASE ?? "";
  const incoming = request.headers.get("authorization")?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  const nonce = request.headers.get("x-ghumioo-invocation") ?? "";
  if (env.GHUMIOO_DEPLOYMENT_STAGE !== "staging" || env.VERCEL_TARGET_ENV !== "staging" ||
      env.VERCEL !== "1" || env.NODE_ENV !== "production" || env.VERCEL_REGION !== "sin1" ||
      request.headers.get("host") !== new URL(stagingOrigin).host || new URL(request.url).origin !== stagingOrigin ||
      !testDatabase.test(name) || !Number.isSafeInteger(expiry) || expiry <= now || expiry - now > 3_600_000 ||
      !fingerprint || !/^[a-f0-9]{64}$/.test(fingerprint) || !incoming || !uuid.test(nonce)) return null;
  const digest = createHash("sha256").update(incoming).digest();
  return timingSafeEqual(digest, Buffer.from(fingerprint, "hex")) ? { expiry, name, nonce } : null;
}

export async function runHostedWorkerRequest<T>(request: Request, isolated: boolean, work: () => Promise<T>) {
  if (isolated && toursPilotExternalDeliveryClosed(process.env)) return { status: "closed" } as const;
  const authorization = authorizeHostedWorkerRequest(request);
  if (!authorization) return { status: "closed" } as const;

  const config = foundationConfig();
  if (!config?.staging || config.origin.origin !== stagingOrigin) return { status: "closed" } as const;
  const url = new URL(config.database);
  url.pathname = `/${authorization.name}`;
  rehearsalPool ??= new Pool({
    connectionString: url.href, max: 3, idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 5_000, query_timeout: 15_000, enableChannelBinding: true,
  }).on("error", () => console.warn("Hosted rehearsal idle connection lost."));

  const client = await rehearsalPool.connect();
  let reserved = false;
  let discard = false;
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '3s'; SET LOCAL lock_timeout = '1s'");
    const { rows: [identity] } = await client.query<{ ok: boolean }>(
      `SELECT current_database() = $1 AND current_user = 'ghumioo_staging_app'
          AND EXISTS (SELECT FROM rehearsal_control.isolation WHERE database_name = $1)
          AND (SELECT count(*) FROM public.supplier_notification_intent) <= 50
          AND (SELECT count(*) FROM public.supplier_notification_job) <= 100 AS ok`, [authorization.name],
    );
    if (!identity?.ok) throw new Error("Rehearsal database identity or fixture budget rejected.");
    await client.query("SELECT pg_advisory_xact_lock(73432001)");
    const { rowCount } = await client.query(
      `INSERT INTO rehearsal_control.invocation (nonce, lease_until)
       SELECT $1, clock_timestamp() + make_interval(secs => $4)
        WHERE (SELECT count(*) FROM rehearsal_control.invocation) < $2
          AND (SELECT count(*) FROM rehearsal_control.invocation WHERE lease_until > clock_timestamp()) < $3
          AND clock_timestamp() < to_timestamp($5::double precision / 1000)
       ON CONFLICT (nonce) DO NOTHING`,
      [authorization.nonce, maxInvocations, maxConcurrent, invocationLeaseSeconds, authorization.expiry],
    );
    await client.query("COMMIT");
    reserved = rowCount === 1;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => { discard = true; });
    throw error;
  } finally {
    client.release(discard);
  }
  if (!reserved) return { status: "bounded" } as const;

  try {
    return { status: "ok", result: await (isolated ? scope.run(rehearsalPool, work) : work()) } as const;
  } finally {
    await rehearsalPool.query(
      "UPDATE rehearsal_control.invocation SET lease_until = clock_timestamp() WHERE nonce = $1",
      [authorization.nonce],
    );
  }
}
