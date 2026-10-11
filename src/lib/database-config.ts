export function databaseOptions(value: string | undefined) {
  if (!value) throw new Error("DATABASE_URL must be configured.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("DATABASE_URL must be a PostgreSQL URL.");
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    !url.pathname.slice(1)
  )
    throw new Error("DATABASE_URL must be a PostgreSQL URL.");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  // Explicit options override weaker sslmode parameters in the connection string.
  return {
    prepare: false as const,
    max: 5,
    connect_timeout: 10,
    idle_timeout: 20,
    ssl: local ? (false as const) : { rejectUnauthorized: true },
  };
}
