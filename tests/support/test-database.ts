export function isolatedTestDatabase(value: string | undefined) {
  const url = value && URL.canParse(value) ? new URL(value) : undefined;
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol) ||
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      !/^\/[a-z0-9_]+_test$/i.test(url.pathname) || !url.username || url.search || url.hash) {
    throw new Error("Use a dedicated loopback PostgreSQL _test database without connection overrides.");
  }
  return url;
}
