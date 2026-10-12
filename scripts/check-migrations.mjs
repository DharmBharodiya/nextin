import { readMigrationFiles } from "drizzle-orm/migrator";
import { connectDatabase, reportDatabaseFailure } from "./database.mjs";
let database;
try {
  database = connectDatabase({ migration: true });
  const files = readMigrationFiles({ migrationsFolder: "./drizzle" });
  const applied = await database`select hash, created_at from drizzle.__drizzle_migrations order by created_at`;
  const matching = applied.every(row => files.some(file => file.folderMillis === Number(row.created_at) && file.hash === row.hash));
  if (!matching) throw new Error("An applied migration differs from its version-controlled source.");
  console.log({ appliedMigrations: applied.length, pendingMigrations: files.length - applied.length, appliedChecksumsMatch: matching });
} catch (error) {
  reportDatabaseFailure(error);
} finally {
  await database?.end({ timeout: 1 });
}
