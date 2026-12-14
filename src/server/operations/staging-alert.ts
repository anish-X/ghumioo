const readinessEvents = {
  probe: "synthetic_check",
  worker: "worker_failure",
  database: "database_probe_failure",
} as const;

export function stagingAlert(event: keyof typeof readinessEvents, region: "sin1", count: number, time = new Date()) {
  if (!Object.hasOwn(readinessEvents, event) || region !== "sin1" || !Number.isSafeInteger(count) || count < 0) {
    throw new Error("Invalid staging alert fields.");
  }
  return {
    environment: "staging",
    region,
    timestamp: time.toISOString(),
    count,
    category: readinessEvents[event],
    severity: event === "probe" ? "info" : "warning",
    diagnostic: "/operations/foundation/notifications",
  } as const;
}
