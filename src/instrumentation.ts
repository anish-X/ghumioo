export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.VERCEL !== "1") {
    if (process.env.GHUMIOO_LOCAL_DEMO === "true") {
      const { foundationConfig } = await import("@/server/database/environment");
      if (foundationConfig()?.preview) return;
    }
    const { startMailWorker } = await import("@/server/email/worker");
    startMailWorker();
    const { startGeographicFixtureWorker } = await import("@/server/geographic-matching/worker");
    startGeographicFixtureWorker();
  }
}
