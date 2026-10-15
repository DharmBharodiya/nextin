import "server-only";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { connection } from "next/server";
import { getVerifiedOrganizer } from "@/lib/auth/identity";
import { getDatabase } from "@/server/db/client";
import { drops } from "@/server/db/schema";
import { launchSchema, type LaunchErrors, type Launch } from "@/lib/drops";
import { queueCountFields, queueMetrics, type QueueCountRow } from "@/server/admission/stats";
import { processAdmission } from "@/server/admission/processing";

export class LaunchError extends Error {
  constructor(
    public status: number,
    message: string,
    public fieldErrors?: LaunchErrors,
  ) {
    super(message);
  }
}
async function organizer() {
  const identity = await getVerifiedOrganizer();
  if (!identity) throw new LaunchError(401, "Sign in to manage your launches.");
  return identity;
}
const fields = {
  id: drops.id,
  title: drops.title,
  description: drops.description,
  slug: drops.slug,
  capacity: drops.capacity,
  startsAt: drops.startsAt,
  status: sql<
    Launch["status"]
  >`case when ${drops.status} = 'scheduled' and ${drops.startsAt} <= now() then 'live'::drop_status else ${drops.status} end`,
  visualTheme: drops.visualTheme,
};
function serialize(
  drop: Omit<Launch, "startsAt"> & { startsAt: Date },
): Launch {
  return { ...drop, startsAt: drop.startsAt.toISOString() };
}
export async function listOwnDrops() {
  const owner = await organizer();
  return (
    await getDatabase()
      .select(fields)
      .from(drops)
      .where(eq(drops.ownerId, owner.id))
      .orderBy(desc(drops.createdAt))
  ).map(serialize);
}

const fieldsWithQueue = { ...fields, ...queueCountFields };
function serializeWithQueue(row: Omit<Launch, "startsAt"> & { startsAt: Date } & QueueCountRow) {
  // Keep internal SQL aliases out of the launch DTO.
  const { queueTotal, queueWaiting, queueActiveOffers, queueConfirmedClaims,
    queueExpiredOffers, queueAvailableCapacity, canJoin, ...drop } = row;
  return { ...serialize(drop), queue: queueMetrics({ queueTotal, queueWaiting,
    queueActiveOffers, queueConfirmedClaims, queueExpiredOffers, queueAvailableCapacity, canJoin }), canJoin };
}
export async function listOwnDropsWithQueue() {
  const owner = await organizer();
  return (await getDatabase().select(fieldsWithQueue).from(drops)
    .where(eq(drops.ownerId, owner.id)).orderBy(desc(drops.createdAt))).map(serializeWithQueue);
}
export async function getOwnDropWithQueue(id: string) {
  const owner = await organizer();
  validateId(id);
  const [drop] = await getDatabase().select(fieldsWithQueue).from(drops)
    .where(and(eq(drops.id, id), eq(drops.ownerId, owner.id)));
  if (!drop) throw new LaunchError(404, "Launch not found.");
  return serializeWithQueue(drop);
}
export async function createDrop(input: unknown) {
  const owner = await organizer();
  const parsed = launchSchema.safeParse(input);
  if (!parsed.success) {
    const errors = Object.fromEntries(
      Object.entries(parsed.error.flatten().fieldErrors).map(
        ([key, values]) => [key, values?.[0]],
      ),
    );
    throw new LaunchError(400, "Check the launch details below.", errors);
  }
  const [drop] = await getDatabase()
    .insert(drops)
    .values({ ...parsed.data, ownerId: owner.id, status: "draft" })
    .returning(fields);
  return serialize(drop);
}
// Every organizer read binds both resource and verified owner, even behind a layout guard.
export async function getOwnDrop(id: string) {
  const owner = await organizer();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    throw new LaunchError(404, "Launch not found.");
  const [drop] = await getDatabase()
    .select(fields)
    .from(drops)
    .where(and(eq(drops.id, id), eq(drops.ownerId, owner.id)));
  if (!drop) throw new LaunchError(404, "Launch not found.");
  return serialize(drop);
}

export async function updateDrop(id: string, input: unknown) {
  const owner = await organizer();
  validateId(id);
  const parsed = launchSchema.safeParse(input);
  if (!parsed.success)
    throw new LaunchError(
      400,
      "Check the launch details below.",
      Object.fromEntries(
        Object.entries(parsed.error.flatten().fieldErrors).map(([k, v]) => [
          k,
          v?.[0],
        ]),
      ),
    );
  return getDatabase().transaction(async (tx) => {
    const filter = and(eq(drops.id, id), eq(drops.ownerId, owner.id));
    const [current] = await tx
      .select(fields)
      .from(drops)
      .where(filter)
      .for("update");
    if (!current) throw new LaunchError(404, "Launch not found.");
    if (current.status === "ended")
      throw new LaunchError(409, "This launch has ended and cannot be edited.");
    if (current.status !== "draft" && parsed.data.slug !== current.slug)
      throw new LaunchError(400, "Published URLs cannot change.", {
        slug: "Keep the published URL.",
      });
    const inventory = await processAdmission(tx, id, false);
    const occupied = current.capacity - inventory.available;
    if (parsed.data.capacity < occupied)
      throw new LaunchError(409, "Capacity cannot be lower than reserved and confirmed invitations.", {
        capacity: `Keep capacity at ${occupied} or more while these invitations are occupied.`,
      });
    const status = ["scheduled", "live"].includes(current.status)
      ? sql`case when ${parsed.data.startsAt.toISOString()}::timestamptz > clock_timestamp() then 'scheduled'::drop_status else 'live'::drop_status end`
      : current.status;
    const [updated] = await tx
      .update(drops)
      .set({ ...parsed.data, status })
      .where(filter)
      .returning(fields);
    await processAdmission(tx, id);
    return serialize(updated);
  });
}
export async function changeDropState(
  id: string,
  action: "publish" | "pause" | "close",
) {
  const owner = await organizer();
  validateId(id);
  return getDatabase().transaction(async (tx) => {
    const filter = and(eq(drops.id, id), eq(drops.ownerId, owner.id));
    const [current] = await tx
      .select(fields)
      .from(drops)
      .where(filter)
      .for("update");
    if (!current) throw new LaunchError(404, "Launch not found.");
    if (current.status === "ended") {
      if (action === "close") {
        await processAdmission(tx, id, false);
        return serialize(current);
      }
      throw new LaunchError(409, "An ended launch cannot resume.");
    }
    if (action !== "publish" && current.status === "draft")
      throw new LaunchError(409, "Publish your draft first.");
    if (action === "publish" && ["scheduled", "live"].includes(current.status)) {
      await processAdmission(tx, id);
      return serialize(current);
    }
    const status =
      action === "publish"
        ? sql`case when ${drops.startsAt} > clock_timestamp() then 'scheduled'::drop_status else 'live'::drop_status end`
        : action === "pause"
          ? "paused"
          : "ended";
    const [updated] = await tx
      .update(drops)
      .set({ status })
      .where(filter)
      .returning(fields);
    await processAdmission(tx, id, action === "publish");
    return serialize(updated);
  });
}
function validateId(id: string) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    throw new LaunchError(404, "Launch not found.");
}
export async function getPublicDrop(slug: string) {
  await connection();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 80) return null;
  const publicFields = {
    title: fields.title,
    description: fields.description,
    slug: fields.slug,
    capacity: fields.capacity,
    startsAt: fields.startsAt,
    status: fields.status,
    visualTheme: fields.visualTheme,
    asOf: sql<number>`(extract(epoch from now()) * 1000)::bigint`.mapWith(
      Number,
    ),
  };
  // Do not expose an internal ID, owner, email, or draft, even to its organizer.
  const [drop] = await getDatabase()
    .select(publicFields)
    .from(drops)
    .where(and(eq(drops.slug, slug), ne(drops.status, "draft")));
  return drop
    ? {
        ...drop,
        startsAt: drop.startsAt.toISOString(),
        asOf: drop.asOf,
      }
    : null;
}
