import "server-only";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { readFileSync } from "node:fs";
import { X509Certificate } from "node:crypto";
import { databaseOptions } from "@/lib/database-config";
import * as schema from "./schema";

function connect() {
  const url = process.env.DATABASE_URL;
  const options = databaseOptions(url);
  const ca = process.env.DATABASE_SSL_CA_PATH;
  return drizzle(
    postgres(url!, {
      ...options,
      ...(ca
        ? {
            ssl: {
              rejectUnauthorized: true,
              ca: new X509Certificate(readFileSync(ca)).toString(),
            },
          }
        : {}),
    }),
    { schema },
  );
}
let client: ReturnType<typeof connect> | undefined;
export function getDatabase() {
  return (client ??= connect());
}
