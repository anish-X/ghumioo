import { Pool } from "pg";
import { evaluateOtpSimulationGate } from "@/features/accounts/otp-policy";
import { maskPhoneE164 } from "@/features/accounts/phone";
import { readFoundationConfig } from "@/server/database/environment-config";
import { unsealSimulatedOtpPayload } from "@/server/auth/otp-crypto";

function parseArgs(argv) {
  const args = { email: undefined, userId: undefined, purpose: undefined };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--email" && argv[i + 1]) {
      args.email = argv[++i];
    } else if (token === "--user" && argv[i + 1]) {
      args.userId = argv[++i];
    } else if (token === "--purpose" && argv[i + 1]) {
      args.purpose = argv[++i];
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.email && !args.userId) {
    console.error("Usage: pnpm otp:inspect --email <synthetic-email> [--purpose verify_account_phone|verify_phone_change]");
    process.exit(2);
  }

  const config = readFoundationConfig(process.env);
  const gate = evaluateOtpSimulationGate(process.env, config);
  if (!gate.allowed) {
    console.error(`Refused: simulated OTP inspection gate closed (${gate.reason}).`);
    process.exit(1);
  }

  const secret = process.env.AUTH_OTP_SECRET.trim();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  try {
    const { rows: [row] } = await pool.query(
      `SELECT o.challenge_id, o.user_id, o.purpose, o.encrypted_payload, o.created_at, o.expires_at,
              c.status AS challenge_status, c.attempts, c.max_attempts
         FROM phone_otp_sim_outbox o
         JOIN phone_verification_challenge c ON c.id = o.challenge_id
         JOIN "user" u ON u.id = o.user_id
        WHERE o.simulated = true
          AND o.delivery_mode = 'local_simulated'
          AND o.encrypted_payload IS NOT NULL
          AND c.status = 'active'
          AND ($1::text IS NULL OR o.user_id = $1)
          AND ($2::text IS NULL OR u.email = lower($2))
          AND ($3::text IS NULL OR o.purpose = $3)
        ORDER BY o.created_at DESC
        LIMIT 1`,
      [args.userId ?? null, args.email ?? null, args.purpose ?? null],
    );

    if (!row) {
      console.log("No active simulated OTP challenge found for the specified synthetic account.");
      process.exit(0);
    }

    const payload = unsealSimulatedOtpPayload(row.challenge_id, row.encrypted_payload, secret);
    console.log(
      JSON.stringify(
        {
          mode: "local_simulated",
          challengeId: row.challenge_id,
          purpose: row.purpose,
          maskedDestination: maskPhoneE164(payload.phoneE164),
          otp: payload.otp,
          attemptsUsed: row.attempts,
          maxAttempts: row.max_attempts,
          expiresAt: row.expires_at,
        },
        null,
        2,
      ),
    );
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
