import "server-only";
import { runGeographicMatch } from "./matcher";
import { runMarketplaceDelivery } from "./notices";
import { geographicMode } from "./policy";

const runtime = globalThis as typeof globalThis & { ghumiooGeographicFixtureWorker?: NodeJS.Timeout };

export function startGeographicFixtureWorker() {
  if (runtime.ghumiooGeographicFixtureWorker || !process.env.GHUMIOO_GEO_FIXTURES) return;
  try {
    if (!geographicMode()) return;
  } catch {
    console.error("Geographic fixture worker configuration is unavailable.");
    return;
  }

  let running = false;
  runtime.ghumiooGeographicFixtureWorker = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runGeographicMatch();
      await runMarketplaceDelivery();
    } catch {
      console.error("Geographic fixture worker could not complete a pass.");
    } finally {
      running = false;
    }
  }, 1_000).unref();
}
