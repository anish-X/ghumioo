import { createHash, timingSafeEqual } from "node:crypto";
import { foundationConfig } from "@/server/database/environment";
import { validCronSecret } from "@/server/database/environment-config";
import { drainMail, drainStagingCanaryMail } from "@/server/email/outbox";
import { reserveStagingEmailInvocation } from "@/server/email/staging-canary";
import { stagingCanaryOrigin } from "@/server/email/staging-canary-config";
import { cleanMailAndAuthState } from "@/server/email/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  const nonce = request.headers.get("x-ghumioo-invocation") ?? "";
  if (!token || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(nonce) ||
      request.headers.get("host") !== "staging.ghumioo.com" || request.headers.get("origin") !== stagingCanaryOrigin ||
      new URL(request.url).origin !== stagingCanaryOrigin || process.env.VERCEL_REGION !== "sin1") {
    return new Response(null, { status: 404, headers });
  }
  try {
    const settings = foundationConfig();
    const canary = settings?.emailCanary;
    if (!settings?.staging || !canary || !timingSafeEqual(createHash("sha256").update(token).digest(),
      Buffer.from(canary.dispatchHash, "hex"))) return new Response(null, { status: 404, headers });
    if (!await reserveStagingEmailInvocation(canary.policy, nonce)) return new Response(null, { status: 409, headers });
    const summary = await drainStagingCanaryMail();
    return summary ? Response.json(summary, { headers }) : new Response(null, { status: 409, headers });
  } catch {
    console.error("Protected staging email dispatch could not complete.");
    return new Response(null, { status: 503, headers });
  }
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (process.env.VERCEL !== "1" || !validCronSecret(secret)) {
    return new Response(null, { status: 404, headers });
  }
  if (request.method !== "GET") return new Response(null, { status: 405, headers });
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return new Response(null, { status: 401, headers });
  }

  try {
    const config = foundationConfig();
    if (!config) return Response.json({ ok: false }, { status: 503, headers });
    if (request.headers.get("host") !== config.origin.host) return new Response(null, { status: 404, headers });
    const summary = await drainMail();
    await cleanMailAndAuthState();
    return Response.json({ ok: true, ...summary }, { headers });
  } catch {
    console.error("Scheduled email worker could not complete its database sweep.");
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
