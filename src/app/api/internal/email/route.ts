import { createHash, timingSafeEqual } from "node:crypto";
import { foundationConfig } from "@/server/database/environment";
import { validCronSecret } from "@/server/database/environment-config";
import { drainCanaryMail, drainMail } from "@/server/email/outbox";
import { reserveEmailCanaryInvocation } from "@/server/email/staging-canary";
import { cleanMailAndAuthState } from "@/server/email/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  const nonce = request.headers.get("x-ghumioo-invocation") ?? "";
  if (!token || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(nonce) ||
      process.env.VERCEL_REGION !== "sin1") {
    return new Response(null, { status: 404, headers });
  }
  try {
    const canary = foundationConfig()?.emailCanary;
    if (!canary || request.headers.get("host") !== new URL(canary.policy.origin).host ||
      request.headers.get("origin") !== canary.policy.origin || new URL(request.url).origin !== canary.policy.origin ||
      !timingSafeEqual(createHash("sha256").update(token).digest(),
      Buffer.from(canary.dispatchHash, "hex"))) return new Response(null, { status: 404, headers });
    if (!await reserveEmailCanaryInvocation(canary.policy, nonce)) return new Response(null, { status: 409, headers });
    const summary = await drainCanaryMail();
    return summary ? Response.json(summary, { headers }) : new Response(null, { status: 409, headers });
  } catch {
    console.error("Protected email canary dispatch could not complete.");
    return new Response(null, { status: 503, headers });
  }
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const production = process.env.VERCEL_TARGET_ENV === "production";
  if (process.env.VERCEL !== "1" || !validCronSecret(secret) ||
      (production && process.env.GHUMIOO_PRODUCTION_EMAIL_ENABLED !== "true")) {
    return new Response(null, { status: 404, headers });
  }
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return new Response(null, { status: 401, headers });
  }

  try {
    const config = foundationConfig();
    if (!config) return Response.json({ ok: false }, { status: 503, headers });
    const host = request.headers.get("host");
    // Vercel Schedules can target its deployment hostname. Customer auth still requires the canonical host.
    const trustedHost = host === config.origin.host || (production && host !== null &&
      [process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL].includes(host));
    if (config.emailCanaryRequired || !trustedHost || (production && !config.productionMail)) {
      return new Response(null, { status: 404, headers });
    }
    const summary = await drainMail();
    if (!production || new Date().getUTCMinutes() < 15) await cleanMailAndAuthState(production ? 1000 : null);
    return Response.json({ ok: true, ...summary }, { headers });
  } catch {
    console.error("Scheduled email worker could not complete its database sweep.");
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
