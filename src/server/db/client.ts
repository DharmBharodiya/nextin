import "server-only";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { verifiedDatabaseTLS } from "./tls.mjs";
import { databaseOptions } from "@/lib/database-config";
import * as schema from "./schema";

function connect() {
  const url = process.env.DATABASE_URL;
  const options = databaseOptions(url);
  return drizzle(
    postgres(url!, {
      ...options,
      ssl: options.ssl === false ? false : verifiedDatabaseTLS(),
    }),
    { schema },
  );
}
let client: ReturnType<typeof connect> | undefined;
export function getDatabase() {
  return (client ??= connect());
}
