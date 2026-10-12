// @vitest-environment node
import { expect, it } from "vitest";
import { rootCertificates } from "node:tls";
import { mkdirSync, writeFileSync } from "node:fs";
import { verifiedDatabaseTLS } from "@/server/db/tls.mjs";
it("keeps certificate and default hostname verification enabled without a custom CA", () => {
  expect(verifiedDatabaseTLS({})).toEqual({ rejectUnauthorized: true });
});
it("supports a hosted PEM CA without needing a local certificate file", () => {
  const options = verifiedDatabaseTLS({ DATABASE_SSL_CA: rootCertificates[0], DATABASE_SSL_CA_PATH: "this-file-does-not-exist" });
  expect(options.rejectUnauthorized).toBe(true);
  expect(options.ca).toContain("BEGIN CERTIFICATE");
});
it("supports the existing local certificate path and rejects invalid certificates", () => {
  mkdirSync("test-results/tls", { recursive: true });
  writeFileSync("test-results/tls/fixture.crt", rootCertificates[0]);
  expect(verifiedDatabaseTLS({ DATABASE_SSL_CA_PATH: "test-results/tls/fixture.crt" }).rejectUnauthorized).toBe(true);
  expect(() => verifiedDatabaseTLS({ DATABASE_SSL_CA: "invalid" })).toThrow();
});
