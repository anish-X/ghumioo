import "server-only";
import { foundationConfig } from "@/server/database/environment";
import { testOpportunityAccessEnabled } from "@/server/opportunities/policy";

export function geographicMode() {
  const mode = process.env.GHUMIOO_GEO_FIXTURES;
  if (mode !== "automatic" && mode !== "shadow") return;
  const config = foundationConfig();
  if (!config?.local || !testOpportunityAccessEnabled()) return;
  const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
  if (!loopback.has(config.database.hostname) || !loopback.has(config.smtp.hostname) ||
      config.smtp.protocol !== "smtp:" || config.smtp.username || config.smtp.password) return;
  return mode;
}

export function fixtureBatchSize() {
  const size = Number(process.env.GHUMIOO_GEO_BATCH_SIZE ?? 12);
  return Number.isInteger(size) && size >= 1 && size <= 50 ? size : 12;
}

export function packageMatchingEnabled() {
  return process.env.GHUMIOO_PACKAGE_FIXTURES === "true" && Boolean(geographicMode());
}
