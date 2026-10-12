import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { connectDatabase, reportDatabaseFailure } from "./database.mjs";
let client;
try {
  client = connectDatabase({ migration: true });
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  console.log("Reviewed Nextin migrations applied successfully.");
} catch (error) {
  reportDatabaseFailure(error);
} finally {
  await client?.end({ timeout: 1 });
}
