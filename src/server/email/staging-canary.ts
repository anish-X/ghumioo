import "server-only";
import { createHash, createHmac } from "node:crypto";
import type { PoolClient } from "pg";
import { authKey } from "@/server/auth/protected-data";
import { database, transaction } from "@/server/database/connection";
import {
  stagingCanaryDayMs, stagingCanaryLimits, stagingCanaryOrigin, stagingCanaryPrefix,
  type StagingEmailCanary,
} from "./staging-canary-config";

export { stagingEmailCanary } from "./staging-canary-config";
const pauseKey = `${stagingCanaryPrefix}enabled`;
const totalKey = `${stagingCanaryPrefix}total`;
const kindByPurpose = { verify: "register", reset: "reset", email_change: "change_email", email_change_requested: "change_email" } as const;
const pathByKind = { verify: "/verify-email/confirm", reset: "/reset-password", email_change: "/verify-email/change", email_change_requested: "/account/security" } as const;
type Kind = keyof typeof kindByPurpose;
type Mail = { id: string; source: string | null; kind: string; to: string; link: string; queuedAt?: number;
  emailChange?: { account: string; previous: string; current: string } };

const dayBucket = (now: number) => Math.floor((now + 345 * 60_000) / stagingCanaryDayMs);
const fingerprint = (value: string) => createHmac("sha256", authKey("limits"))
  .update(`${stagingCanaryPrefix}${value}`).digest("hex");

async function activeWindow(canary: StagingEmailCanary, client?: PoolClient, lock = false) {
  const { rows: [control] } = await (client ?? database()).query<{ now: string }>(
    `SELECT (extract(epoch FROM clock_timestamp()) * 1000)::bigint AS now
       FROM "rateLimit" WHERE id = $1 AND count = 1 AND "lastRequest" = $2${lock ? " FOR UPDATE" : ""}`,
    [pauseKey, canary.start],
  );
  const now = Number(control?.now);
  return now >= canary.start && now < canary.end ? now : null;
}

function buckets(canary: StagingEmailCanary, now: number, recipient?: string, account?: string): [string, number][] {
  const day = dayBucket(now);
  const entries: [string, number][] = [[totalKey, canary.total], [`${stagingCanaryPrefix}day:${day}`, stagingCanaryLimits.day]];
  if (recipient) entries.push([`${stagingCanaryPrefix}recipient:${day}:${fingerprint(recipient)}`, stagingCanaryLimits.recipient]);
  if (account) entries.push([`${stagingCanaryPrefix}account:${day}:${fingerprint(account)}`, stagingCanaryLimits.account]);
  return entries;
}

export async function stagingEmailCanaryEnabled(canary: StagingEmailCanary, recipient?: string, client?: PoolClient) {
  if (recipient && !canary.recipients.has(recipient)) return false;
  const now = await activeWindow(canary, client);
  if (now === null) return false;
  const caps = buckets(canary, now, recipient);
  const { rows } = await (client ?? database()).query<{ id: string; count: number }>(
    `SELECT id, count FROM "rateLimit" WHERE id = ANY($1::text[])`, [caps.map(([key]) => key)],
  );
  return !caps.some(([key, cap]) => rows.some(row => row.id === key && row.count >= cap));
}

export async function reserveStagingEmailInvocation(canary: StagingEmailCanary, nonce: string) {
  return transaction(async client => {
    const now = await activeWindow(canary, client, true);
    if (now === null) return false;
    const prefix = `${stagingCanaryPrefix}invocation:${canary.start}:`;
    const { rowCount } = await client.query(
      `INSERT INTO "rateLimit" (id, key, count, "lastRequest")
       SELECT $1, $1, 1, $2 WHERE (SELECT count(*) FROM "rateLimit" WHERE key LIKE $3) < 120
       ON CONFLICT (id) DO NOTHING`, [`${prefix}${nonce}`, now, `${prefix}%`],
    );
    return rowCount === 1;
  });
}

export type StagingCanaryOutcome = "paused" | "waiting" | "suppressed" | "budget" | "repeated" | "accepted" | "rejected" | "uncertain";

export async function deliverStagingCanaryMail(canary: StagingEmailCanary, mail: Mail, send: () => Promise<void | "rejected">): Promise<StagingCanaryOutcome> {
  const { id, kind, to, link, source, queuedAt, emailChange } = mail;
  const recipient = to.toLowerCase();
  const changed = kind === "email_changed";
  if ((!changed && !Object.hasOwn(kindByPurpose, kind)) || !canary.recipients.has(recipient) || !source ||
      !queuedAt || queuedAt < canary.start || queuedAt >= canary.end) return "suppressed";
  const warning = kind === "email_change_requested";
  if ((warning || kind === "email_change") && !canary.emailChange) return "suppressed";
  const notice = changed || warning;
  if (changed && (!canary.postChange || !emailChange ||
      ![emailChange.previous, emailChange.current].includes(recipient))) return "suppressed";
  const url = new URL(link);
  const path = changed ? "/account/security" : pathByKind[kind as Kind];
  if (url.origin !== stagingCanaryOrigin || url.username || url.password || url.search || url.pathname !== path ||
      (notice ? Boolean(url.hash) : !/^#[A-Za-z0-9_-]{43}$/.test(url.hash))) return "suppressed";
  const tokenDigest = notice ? null : createHash("sha256").update(url.hash.slice(1)).digest();

  const attemptKey = `${stagingCanaryPrefix}attempt:${id}`;
  const reservation = await transaction(async client => {
    const now = await activeWindow(canary, client, true);
    if (now === null) return "paused";

    const { rows: [proof] } = changed && emailChange ? await client.query<{ subject: string }>(
      `SELECT u.id AS subject FROM "user" u WHERE u.id = $1 AND lower(u.email) = $2 AND u.status = 'active' AND u."emailVerified"
         AND NOT EXISTS (SELECT 1 FROM auth_challenge WHERE id = $3)
         AND (SELECT count(DISTINCT kind) FROM transactional_email WHERE source_id = $3
           AND kind IN ('email_change', 'email_change_requested') AND state = 'accepted' AND application_origin = $4) = 2`,
      [emailChange.account, emailChange.current, source, stagingCanaryOrigin],
    ) : await client.query<{ subject: string }>(
      `SELECT c.subject FROM auth_challenge c LEFT JOIN "user" u ON u.id = c.subject AND u.status = 'active' AND u."emailVerified"
         WHERE c.id = $1 AND c.purpose = $2 AND c.expires_at > clock_timestamp()
         AND (CASE WHEN $4::bytea IS NULL THEN lower(u.email) = $3 AND lower(c.destination) <> $3
                   ELSE c.token_digest = $4 AND lower(c.destination) = $3 END)
         AND (c.purpose = 'register' OR u.id IS NOT NULL)
         AND (c.purpose <> 'reset' OR lower(u.email) = lower(c.destination))`, [source, kindByPurpose[kind as Kind], recipient, tokenDigest],
    );
    if (!proof) return "suppressed";
    if (kind === "email_change") {
      const warningAccepted = await client.query(`SELECT 1 FROM transactional_email
        WHERE source_id = $1 AND kind = 'email_change_requested' AND state = 'accepted'
          AND application_origin = $2`, [source, stagingCanaryOrigin]);
      if (!warningAccepted.rowCount) return "waiting";
    }
    const caps = buckets(canary, now, recipient, kind === "verify" ? recipient : proof.subject);
    const { rows: current } = await client.query<{ id: string; count: number }>(
      `SELECT id, count FROM "rateLimit" WHERE id = ANY($1::text[])`, [[attemptKey, ...caps.map(([key]) => key)]],
    );
    const prior = current.find(row => row.id === attemptKey);
    if (prior) return prior.count === 2 ? "accepted" : "repeated";
    if (caps.some(([key, cap]) => current.some(row => row.id === key && row.count >= cap))) return "budget";
    await client.query(
      `INSERT INTO "rateLimit" (id, key, count, "lastRequest")
       SELECT key, key, 1, $2 FROM unnest($1::text[]) AS key
       ON CONFLICT (id) DO UPDATE SET count = "rateLimit".count + 1, "lastRequest" = EXCLUDED."lastRequest"`,
      [[attemptKey, ...caps.map(([key]) => key)], now],
    );
    return "reserved";
  });
  if (reservation !== "reserved") return reservation;

  let status: "accepted" | "uncertain" | "rejected" = "accepted";
  try {
    if (await send() === "rejected") status = "rejected";
  } catch {
    status = "uncertain";
  }
  await database().query(`UPDATE "rateLimit" SET count = $2 WHERE id = $1 AND count = 1`,
    [attemptKey, status === "accepted" ? 2 : status === "uncertain" ? 3 : 4]);
  return status;
}
