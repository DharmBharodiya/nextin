import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  foreignKey,
  pgEnum,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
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
export const queueStatus = pgEnum("queue_status", ["waiting", "offered", "confirmed", "expired"]);
export const offerStatus = pgEnum("offer_status", ["active", "claimed", "expired"]);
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
    nextEntryNumber: integer("next_entry_number").notNull().default(1),
    offerTTLSeconds: integer("offer_ttl_seconds").notNull().default(300),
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
    check("drops_next_entry_positive", sql`${t.nextEntryNumber} > 0`),
    check("drops_offer_ttl_valid", sql`${t.offerTTLSeconds} between 1 and 3600`),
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

export const queueEntries = pgTable(
  "queue_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    dropId: uuid("drop_id")
      .notNull()
      .references(() => drops.id, { onDelete: "cascade" }),
    visitorId: uuid("visitor_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    entryNumber: integer("entry_number").notNull(),
    status: queueStatus("status").notNull().default("waiting"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("queue_entries_drop_visitor_unique").on(t.dropId, t.visitorId),
    unique("queue_entries_drop_number_unique").on(t.dropId, t.entryNumber),
    unique("queue_entries_id_drop_unique").on(t.id, t.dropId),
    check("queue_entries_number_positive", sql`${t.entryNumber} > 0`),
    index("queue_entries_drop_status_number_idx").on(t.dropId, t.status, t.entryNumber),
    pgPolicy("queue_entries_visitor_read", {
      for: "select",
      to: authenticatedRole,
      using: sql`(select auth.uid()) = ${t.visitorId}`,
    }),
  ],
).enableRLS();
export type QueueEntry = typeof queueEntries.$inferSelect;

export const admissionOffers = pgTable("admission_offers", {
  id: uuid("id").defaultRandom().primaryKey(),
  dropId: uuid("drop_id").notNull().references(() => drops.id, { onDelete: "cascade" }),
  queueEntryId: uuid("queue_entry_id").notNull(),
  status: offerStatus("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
}, t => [
  foreignKey({ name: "offers_entry_drop_fk", columns: [t.queueEntryId, t.dropId], foreignColumns: [queueEntries.id, queueEntries.dropId] }).onDelete("cascade"),
  unique("offers_id_entry_drop_unique").on(t.id, t.queueEntryId, t.dropId),
  uniqueIndex("offers_one_active_entry_idx").on(t.queueEntryId).where(sql`${t.status} = 'active'`),
  index("offers_drop_status_expiry_idx").on(t.dropId, t.status, t.expiresAt),
  check("offers_finite_times", sql`isfinite(${t.createdAt}) and isfinite(${t.expiresAt}) and ${t.expiresAt} > ${t.createdAt}`),
  check("offers_claimed_time", sql`(${t.status} = 'claimed' and ${t.claimedAt} is not null and ${t.claimedAt} >= ${t.createdAt} and ${t.claimedAt} < ${t.expiresAt}) or (${t.status} <> 'claimed' and ${t.claimedAt} is null)`),
  pgPolicy("offers_visitor_read", { for: "select", to: authenticatedRole, using: sql`exists (select 1 from public.queue_entries e where e.id = ${t.queueEntryId} and e.visitor_id = (select auth.uid()))` }),
]).enableRLS();

export const claims = pgTable("claims", {
  id: uuid("id").defaultRandom().primaryKey(),
  dropId: uuid("drop_id").notNull().references(() => drops.id, { onDelete: "cascade" }),
  queueEntryId: uuid("queue_entry_id").notNull().unique(),
  offerId: uuid("offer_id").notNull().unique(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }).notNull().defaultNow(),
  referenceCode: uuid("reference_code").notNull().defaultRandom().unique(),
}, t => [
  foreignKey({ name: "claims_offer_entry_drop_fk", columns: [t.offerId, t.queueEntryId, t.dropId], foreignColumns: [admissionOffers.id, admissionOffers.queueEntryId, admissionOffers.dropId] }).onDelete("cascade"),
  index("claims_drop_confirmed_idx").on(t.dropId, t.confirmedAt),
  check("claims_time_finite", sql`isfinite(${t.confirmedAt})`),
  pgPolicy("claims_visitor_read", { for: "select", to: authenticatedRole, using: sql`exists (select 1 from public.queue_entries e where e.id = ${t.queueEntryId} and e.visitor_id = (select auth.uid()))` }),
]).enableRLS();
