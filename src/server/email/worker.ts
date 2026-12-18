import "server-only";
import { database } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";
import { drainMail } from "./outbox";

const processState = globalThis as typeof globalThis & { ghumiooMailWorker?: NodeJS.Timeout };

export async function cleanMailAndAuthState(limit: number | null = null) {
  const pool = database();
  await pool.query(`DELETE FROM auth_challenge WHERE id IN
    (SELECT id FROM auth_challenge WHERE expires_at < now() - interval '1 day' LIMIT $1)`, [limit]);
  await pool.query(`DELETE FROM transactional_email WHERE id IN
    (SELECT id FROM transactional_email WHERE state <> 'queued' AND updated_at < now() - interval '30 days' LIMIT $1)`, [limit]);
  await pool.query(`DELETE FROM "rateLimit" WHERE id IN
    (SELECT id FROM "rateLimit" WHERE key LIKE 'auth-v1:%' AND "lastRequest" < $1 LIMIT $2)`,
  [Date.now() - 86_400_000, limit]);
}

export function startMailWorker() {
  if (processState.ghumiooMailWorker || !process.env.DATABASE_URL) return;
  try {
    const settings = foundationConfig();
    if (!settings || settings.emailCanaryRequired) return;
  } catch {
    console.error("Transactional email worker configuration is unavailable.");
    return;
  }

  let running = false;
  let nextCleanup = 0;
  processState.ghumiooMailWorker = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await drainMail();
      if (Date.now() >= nextCleanup) {
        await cleanMailAndAuthState();
        nextCleanup = Date.now() + 3_600_000;
      }
    } catch {
      console.error("Transactional email worker could not complete its database sweep.");
    } finally {
      running = false;
    }
  }, 5_000).unref();
}
