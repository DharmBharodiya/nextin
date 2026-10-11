import nextEnv from "@next/env";
import postgres from "postgres";
import { readFileSync } from "node:fs";
import { X509Certificate } from "node:crypto";
nextEnv.loadEnvConfig(process.cwd());

export function connectDatabase({ migration = false } = {}) {
  const value =
    (migration && process.env.MIGRATION_DATABASE_URL) ||
    process.env.DATABASE_URL;
  if (!value) throw new Error("Database connection is not configured.");
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Database URL is invalid.");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol))
    throw new Error("Database URL is invalid.");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const ca = process.env.DATABASE_SSL_CA_PATH;
  return postgres(value, {
    max: 1,
    prepare: false,
    connect_timeout: 10,
    idle_timeout: 5,
    ssl: local
      ? false
      : {
          rejectUnauthorized: true,
          ...(ca
            ? { ca: new X509Certificate(readFileSync(ca)).toString() }
            : {}),
        },
    onnotice: () => {},
  });
}
export function reportDatabaseFailure(error) {
  const allowed = [
    "SELF_SIGNED_CERT_IN_CHAIN",
    "DEPTH_ZERO_SELF_SIGNED_CERT",
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "ENOTFOUND",
    "ECONNREFUSED",
    "ETIMEDOUT",
    "28P01",
    "42501",
    "ENOENT",
    "ERR_TLS_CERT_ALTNAME_INVALID",
    "ERR_OSSL_PEM_NO_START_LINE",
    "ERR_OSSL_ASN1_WRONG_TAG",
    "CERT_HAS_EXPIRED",
  ];
  console.error(
    "Database operation failed; connection details omitted.",
    allowed.includes(error?.code)
      ? error.code
      : "Check connectivity/configuration.",
  );
  process.exitCode = 1;
}
