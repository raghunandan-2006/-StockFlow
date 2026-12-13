import pg from "pg";

export function fixtureClient(testOnly = false) {
  const value = process.env.TEST_DATABASE_URL ?? "";
  const url = URL.canParse(value) ? new URL(value) : null;
  const names = testOnly
    ? ["/stockflow_test"]
    : ["/stockflow_test", "/stockflow_synthetic_dev"];
  if (
    process.env.NODE_ENV === "production" ||
    !url ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    !names.includes(url.pathname) ||
    url.search ||
    url.hash
  ) {
    throw new Error("A dedicated loopback synthetic database is required");
  }
  return new pg.Client({
    connectionString: value,
    connectionTimeoutMillis: 3000,
    statement_timeout: 15000,
  });
}
