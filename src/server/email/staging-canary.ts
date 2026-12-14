import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { authKey } from "@/server/auth/protected-data";
import { database, transaction } from "@/server/database/connection";

const address = z.email();
const origin = "https://staging.ghumioo.com";
const namespace = "staging-email-canary:v1:";
const pauseKey = `${namespace}enabled`;
const dayMs = 86_400_000;
const limits = { total: 50, day: 20, recipient: 8, account: 8 } as const;
const kindByPurpose = { verify: "register", reset: "reset", email_change: "change_email" } as const;
const pathByKind = { verify: "/verify-email/confirm", reset: "/reset-password", email_change: "/verify-email/change" } as const;
type Kind = keyof typeof kindByPurpose;
type Canary = { recipients: ReadonlySet<string>; sender: string; start: number; end: number };
type Mail = { id: string; source: string | null; kind: string; to: string; link: string; queuedAt?: number };

export function stagingEmailCanary(env: NodeJS.ProcessEnv, smtp: URL, from: string): Canary | null {
  if (env.VERCEL !== "1" || env.VERCEL_TARGET_ENV !== "staging" || env.GHUMIOO_DEPLOYMENT_STAGE !== "staging" ||
      env.GHUMIOO_STAGING_AUTH_EMAIL_CANARY !== "true" || smtp.protocol !== "smtps:" || smtp.hostname !== "smtp.resend.com" ||
      (smtp.port && smtp.port !== "465") || smtp.username !== "resend" || !smtp.password) return null;

  const sender = env.GHUMIOO_STAGING_AUTH_EMAIL_FROM;
  const recipients = (env.GHUMIOO_STAGING_AUTH_EMAIL_RECIPIENTS ?? "").split(",").map(value => value.trim().toLowerCase());
  const start = Number(env.GHUMIOO_STAGING_AUTH_EMAIL_START_MS);
  const end = Number(env.GHUMIOO_STAGING_AUTH_EMAIL_END_MS);
  if (!sender || sender !== from || !address.safeParse(sender).success || !sender.endsWith("@ghumioo.com") ||
      recipients.length > 3 || recipients.some(value => !address.safeParse(value).success) ||
      new Set(recipients).size !== recipients.length || !Number.isSafeInteger(start) || start <= 0 ||
      !Number.isSafeInteger(end) || end <= start || end - start > 7 * dayMs) return null;
  return { recipients: new Set(recipients), sender, start, end };
}

export async function stagingEmailCanaryEnabled(canary: Canary) {
  const { rowCount } = await database().query(
    `SELECT 1 FROM "rateLimit" WHERE id = $1 AND count = 1 AND "lastRequest" = $2
       AND clock_timestamp() >= to_timestamp($2::double precision / 1000)
       AND clock_timestamp() < to_timestamp($3::double precision / 1000)`,
    [pauseKey, canary.start, canary.end],
  );
  return rowCount === 1;
}

export type StagingCanaryOutcome = "paused" | "suppressed" | "budget" | "repeated" | "accepted" | "uncertain";

export async function deliverStagingCanaryMail(canary: Canary, mail: Mail, send: () => Promise<void>): Promise<StagingCanaryOutcome> {
  const { id, kind, to, link, source, queuedAt } = mail;
  const recipient = to.toLowerCase();
  if (!Object.hasOwn(kindByPurpose, kind) || !canary.recipients.has(recipient) || !source ||
      !queuedAt || queuedAt < canary.start || queuedAt >= canary.end) return "suppressed";
  const url = new URL(link);
  if (url.origin !== origin || url.username || url.password || url.pathname !== pathByKind[kind as Kind]) return "suppressed";

  const attemptKey = `${namespace}attempt:${id}`;
  const reservation = await transaction(async client => {
    const { rows: [control] } = await client.query<{ open: boolean; now: string }>(
      `SELECT count = 1 AND "lastRequest" = $2 AS open,
              (extract(epoch FROM clock_timestamp()) * 1000)::bigint AS now
         FROM "rateLimit" WHERE id = $1 FOR UPDATE`, [pauseKey, canary.start],
    );
    const now = Number(control?.now);
    if (!control?.open || now < canary.start || now >= canary.end) return "paused";

    const { rows: [challenge] } = await client.query<{ subject: string }>(
      `SELECT subject FROM auth_challenge WHERE id = $1 AND purpose = $2
          AND lower(destination) = $3 AND expires_at > clock_timestamp()`, [source, kindByPurpose[kind as Kind], recipient],
    );
    if (!challenge) return "suppressed";
    const fingerprint = (value: string) => createHmac("sha256", authKey("limits")).update(`${namespace}${value}`).digest("hex");
    const day = Math.floor((now + 345 * 60_000) / dayMs);
    const account = kind === "verify" ? recipient : challenge.subject;
    const buckets: [string, number][] = [
      [`${namespace}total`, limits.total],
      [`${namespace}day:${day}`, limits.day],
      [`${namespace}recipient:${day}:${fingerprint(recipient)}`, limits.recipient],
      [`${namespace}account:${day}:${fingerprint(account)}`, limits.account],
    ];
    const { rows: current } = await client.query<{ id: string; count: number }>(
      `SELECT id, count FROM "rateLimit" WHERE id = ANY($1::text[])`, [[attemptKey, ...buckets.map(([key]) => key)]],
    );
    if (current.some(row => row.id === attemptKey)) return "repeated";
    if (buckets.some(([key, cap]) => current.some(row => row.id === key && row.count >= cap))) return "budget";
    await client.query(
      `INSERT INTO "rateLimit" (id, key, count, "lastRequest")
       SELECT key, key, 1, $2 FROM unnest($1::text[]) AS key
       ON CONFLICT (id) DO UPDATE SET count = "rateLimit".count + 1, "lastRequest" = EXCLUDED."lastRequest"`,
      [[attemptKey, ...buckets.map(([key]) => key)], now],
    );
    return "reserved";
  });
  if (reservation !== "reserved") return reservation;

  let status: "accepted" | "uncertain" = "accepted";
  try {
    await send();
  } catch {
    status = "uncertain";
  }
  await database().query(`UPDATE "rateLimit" SET count = $2 WHERE id = $1 AND count = 1`,
    [attemptKey, status === "accepted" ? 2 : 3]);
  return status;
}
