import { setTimeout } from "node:timers/promises";
import { buildNotificationWorkerConfig } from "@/features/notifications/policy";
import { database, transaction } from "@/server/database/connection";
import { runHostedWorkerRequest } from "@/server/database/hosted-worker-simulation";
import { SimulatedResendEmailAdapter } from "@/server/notifications/adapters/simulated-resend";
import { SimulatedSparrowSmsAdapter } from "@/server/notifications/adapters/simulated-sparrow-sms";
import {
  claimDueNotificationJobs, processClaimedNotificationJob,
  recoverExpiredNotificationLeases, runNotificationWorkerPass,
} from "@/server/notifications/worker";
import { stagingAlert } from "@/server/operations/staging-alert";

export const runtime = "nodejs";
export const maxDuration = 45;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const moduleReady = performance.now();
let firstMeasurement = true;
const ms = (start: number) => Math.round((performance.now() - start) * 10) / 10;
const readinessSql = `SELECT transactional_email.application_origin FROM "user", "session", account, "rateLimit", auth_challenge, transactional_email WHERE false`;

async function measureDatabase() {
  const firstInInstance = firstMeasurement;
  firstMeasurement = false;
  const moduleToMeasurementMs = ms(moduleReady);
  const processAgeMs = Math.round(process.uptime() * 1000);
  const pool = database();
  let newConnection = false;
  const onConnect = () => { newConnection = true; };
  pool.on("connect", onConnect);
  const acquireStart = performance.now();
  const client = await pool.connect().finally(() => pool.removeListener("connect", onConnect));
  const acquireMs = ms(acquireStart);
  const queryMs: number[] = [];
  let computeAgeSeconds: number | undefined;
  try {
    for (let index = 0; index < 3; index++) {
      const start = performance.now();
      await client.query(readinessSql);
      queryMs.push(ms(start));
    }
    const { rows: [sample] } = await client.query<{ age: number }>(
      "SELECT extract(epoch FROM clock_timestamp() - pg_postmaster_start_time())::int AS age",
    );
    computeAgeSeconds = sample?.age;
  } finally {
    client.release();
  }
  const txStart = performance.now();
  await transaction(client => client.query(readinessSql));
  return { firstInInstance, moduleToMeasurementMs, processAgeMs, acquireMs, newConnection, queryMs,
    transactionMs: ms(txStart), computeAgeSeconds };
}

async function staleClaim() {
  const config = buildNotificationWorkerConfig({}, { workerId: "hosted-rehearsal-stale", batchSize: 1, leaseSeconds: 5 });
  const [stale] = await claimDueNotificationJobs(config);
  if (!stale) return { claimed: 0 };
  await setTimeout(5_250);
  const recovered = await recoverExpiredNotificationLeases(config.workerId);
  const adapters = { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() };
  const result = await processClaimedNotificationJob(stale, config, adapters);
  return { claimed: 1, fenced: result.outcome === "fenced_out", recovered: recovered.reclaimedPreDispatch,
    staleAdapterCalls: adapters.email.totalCalls + adapters.sms.totalCalls };
}

export async function POST(request: Request) {
  const command = request.headers.get("x-ghumioo-rehearsal-operation");
  if (command !== "measure" && command !== "run" && command !== "retry" && command !== "interrupt" &&
      command !== "stale" && command !== "alert") return new Response(null, { status: 404, headers });
  const start = performance.now();
  const worker = command === "run" || command === "retry" || command === "interrupt" || command === "stale";
  try {
    const execution = await runHostedWorkerRequest(request, worker, async () => {
      if (command === "measure") return measureDatabase();
      if (command === "stale") return staleClaim();
      if (command === "alert") {
        const alert = stagingAlert("probe", "sin1", 1);
        console.info("Staging operational alert.", alert);
        return alert;
      }
      const email = new SimulatedResendEmailAdapter({ defaultFault: command === "retry"
        ? { mode: "retryable_rejection" } : { mode: "accept" } });
      const sms = new SimulatedSparrowSmsAdapter({ defaultFault: command === "interrupt"
        ? { mode: "crash_after_acceptance" } : { mode: "accept" } });
      const outcome = await runNotificationWorkerPass({
        config: { workerId: "hosted-rehearsal", batchSize: command === "run" ? 10 : 2,
          concurrency: 2, leaseSeconds: 5, providerTimeoutMs: 500, initialRetryDelaySeconds: 2, maxRetryDelaySeconds: 5 },
        adapters: { email, sms },
        random: () => 0,
        skipReconcile: true,
      });
      return { ...outcome, emailAdapterCalls: email.totalCalls, smsAdapterCalls: sms.totalCalls };
    });
    if (execution.status !== "ok") return new Response(null, { status: execution.status === "bounded" ? 409 : 404, headers });
    return Response.json({ region: "sin1", runtimeMs: ms(start), result: execution.result }, { headers });
  } catch {
    console.warn("Staging operational alert.", stagingAlert(worker ? "worker" : "database", "sin1", 1));
    return new Response(null, { status: 503, headers });
  }
}
