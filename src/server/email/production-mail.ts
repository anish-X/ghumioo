import "server-only";
import type { PoolClient } from "pg";
import { database, transaction } from "@/server/database/connection";
import type { readFoundationConfig } from "@/server/database/environment-config";

type Policy = NonNullable<NonNullable<ReturnType<typeof readFoundationConfig>>["productionMail"]>;
const prefix = "production-email:v1:";
const modeKey = prefix + "mode";

export async function productionMailMode(client?: PoolClient) {
  const { rows: [row] } = await (client ?? database()).query<{ count: number }>(
    'SELECT count FROM "rateLimit" WHERE id = $1', [modeKey],
  );
  return row?.count === 2 ? "public" : row?.count === 1 ? "pilot" : "closed";
}

export async function productionRecipientAllowed(policy: Policy, email: string, client: PoolClient) {
  const mode = await productionMailMode(client);
  return mode === "public" || (mode === "pilot" && policy.recipients.has(email.toLowerCase()));
}

export async function reserveProductionMail(policy: Policy, email: string, id: string, attempt: number) {
  return transaction(async (client) => {
    // One short lock serializes all reservations, including the first send in a new period.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [prefix]);
    const mode = await productionMailMode(client);
    if (mode === "closed") return { reason: "paused", retryAt: new Date(Date.now() + 60_000) } as const;
    if (mode === "pilot" && !policy.recipients.has(email.toLowerCase())) return { reason: "recipient" } as const;
    const { rows: [pending] } = await client.query<{ now: Date }>(
      "SELECT clock_timestamp() AS now FROM transactional_email WHERE id = $1 AND attempts = $2 AND state = 'queued' AND expires_at > clock_timestamp()",
      [id, attempt],
    );
    if (!pending) return { reason: "stale" } as const;

    const now = pending.now;
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const day = now.getUTCDate();
    const daily = { key: prefix + "daily", start: Date.UTC(year, month, day), limit: policy.dailyLimit };
    const monthly = { key: prefix + "monthly", start: Date.UTC(year, month, 1), limit: policy.monthlyLimit };
    const pilot = { key: prefix + "pilot", start: 0, limit: 6 };
    const periods = mode === "pilot" ? [daily, monthly, pilot] : [daily, monthly];
    const { rows } = await client.query<{ id: string; count: number; lastRequest: string }>(
      'SELECT id, count, "lastRequest" FROM "rateLimit" WHERE id = ANY($1::text[])',
      [periods.map(period => period.key)],
    );
    const exhausted = (period: typeof daily) => rows.some(row => row.id === period.key &&
      Number(row.lastRequest) === period.start && row.count >= period.limit);
    if (exhausted(monthly)) return { reason: "monthly_limit", retryAt: new Date(Date.UTC(year, month + 1, 1)) } as const;
    if (exhausted(daily)) return { reason: "daily_limit", retryAt: new Date(Date.UTC(year, month, day + 1)) } as const;
    if (mode === "pilot" && exhausted(pilot)) {
      return { reason: "pilot_limit", retryAt: new Date(now.getTime() + 15 * 60_000) } as const;
    }
    await client.query(
      `INSERT INTO "rateLimit" (id, key, count, "lastRequest")
       SELECT id, id, 1, period_start FROM unnest($1::text[], $2::bigint[]) AS period(id, period_start)
       ON CONFLICT (id) DO UPDATE SET count = CASE WHEN "rateLimit"."lastRequest" = EXCLUDED."lastRequest"
         THEN "rateLimit".count + 1 ELSE 1 END, "lastRequest" = EXCLUDED."lastRequest"`,
      [periods.map(period => period.key), periods.map(period => period.start)],
    );
    return { reason: "reserved" } as const;
  });
}
