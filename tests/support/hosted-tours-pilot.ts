const databaseHost = "ep-synthetic-pooler.ap-southeast-1.aws.neon.tech";

export const syntheticHostedToursEnv = {
  NODE_ENV: "production",
  VERCEL: "1",
  VERCEL_TARGET_ENV: "production",
  BETTER_AUTH_URL: "https://ghumioo.com",
  GHUMIOO_PRODUCTION_DATABASE_HOST: databaseHost,
  DATABASE_URL: `postgresql://ghumioo_prod_app:fixture@${databaseHost}/neondb?sslmode=verify-full`,
  BETTER_AUTH_SECRET: "a".repeat(40),
  AUTH_MAIL_KEY: "b".repeat(64),
  AUTH_FROM_EMAIL: "accounts@example.com",
  TRAVEL_REQUEST_SUBMISSION_ENABLED: "true",
} satisfies NodeJS.ProcessEnv;

export function syntheticPilotProfile(travellerIds: string[], now: number, revision = 1, generation = 1) {
  return {
    version: 1, generation, id: "synthetic-l51", state: "approved", travellerIds,
    validFrom: new Date(now - 60_000).toISOString(), expiresAt: new Date(now + 600_000).toISOString(),
    tripStarts: [{ key: "kathmandu", revision }],
  };
}
