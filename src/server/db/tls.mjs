import { readFileSync } from "node:fs";
import { X509Certificate } from "node:crypto";

// Shared by the server client and migration tooling. Never disable verification.
/** @param {Record<string, string | undefined>} environment */
export function verifiedDatabaseTLS(environment = process.env) {
  const pem = environment.DATABASE_SSL_CA;
  const file = environment.DATABASE_SSL_CA_PATH;
  const certificate = pem || (file ? readFileSync(file) : undefined);
  return {
    rejectUnauthorized: true,
    ...(certificate ? { ca: new X509Certificate(certificate).toString() } : {}),
  };
}
