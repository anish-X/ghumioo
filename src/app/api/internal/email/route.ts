import { timingSafeEqual } from "node:crypto";
import { foundationConfig } from "@/server/database/environment";
import { validCronSecret } from "@/server/database/environment-config";
import { drainMail } from "@/server/email/outbox";
import { cleanMailAndAuthState } from "@/server/email/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const headers = { "Cache-Control": "private, no-store" };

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
