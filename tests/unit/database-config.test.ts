import { expect, it } from "vitest";
import { databaseOptions } from "@/lib/database-config";
it("requires PostgreSQL and TLS certificate verification for remote databases", () => {
  expect(() => databaseOptions(undefined)).toThrow("must be configured");
  expect(() => databaseOptions("https://example.test/db")).toThrow(
    "PostgreSQL",
  );
  const options = databaseOptions(
    "postgresql://fixture:fixture@example.test/db?sslmode=disable",
  );
  expect(options.ssl).toEqual({ rejectUnauthorized: true });
  expect(options.prepare).toBe(false);
});
