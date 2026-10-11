import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgEnum,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";

export const dropStatus = pgEnum("drop_status", [
  "draft",
  "scheduled",
  "live",
  "paused",
  "ended",
]);
export const visualTheme = pgEnum("visual_theme", [
  "minimal",
  "editorial",
  "poster",
]);
export const drops = pgTable(
  "drops",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    slug: varchar("slug", { length: 80 }).notNull().unique(),
    title: varchar("title", { length: 120 }).notNull(),
    description: text("description").notNull().default(""),
    capacity: integer("capacity").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    status: dropStatus("status").notNull().default("draft"),
    visualTheme: visualTheme("visual_theme").notNull().default("minimal"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("drops_owner_created_idx").on(t.ownerId, t.createdAt),
    check("drops_capacity_positive", sql`${t.capacity} > 0`),
    check("drops_slug_format", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    check("drops_title_nonempty", sql`length(btrim(${t.title})) > 0`),
    check("drops_description_length", sql`length(${t.description}) <= 2000`),
    check("drops_start_finite", sql`isfinite(${t.startsAt})`),
    pgPolicy("drops_owner_access", {
      for: "all",
      to: authenticatedRole,
      using: sql`(select auth.uid()) = ${t.ownerId}`,
      withCheck: sql`(select auth.uid()) = ${t.ownerId}`,
    }),
  ],
).enableRLS();
export type Drop = typeof drops.$inferSelect;
