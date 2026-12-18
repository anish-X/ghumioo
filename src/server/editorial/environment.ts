import "server-only";
import { foundationConfig } from "@/server/database/environment";

export function editorialFixturesEnabled() {
  if (process.env.GHUMIOO_WEBSITE_CONTENT_BUILD_ENABLED !== "true" ||
      process.env.GHUMIOO_WEBSITE_CONTENT_FIXTURES !== "true") return false;
  const settings = foundationConfig();
  return Boolean(settings?.isolatedTest && !settings.vercel && !settings.demo && !settings.staging &&
    !settings.database.search && !settings.database.hash);
}
