import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getVerifiedOrganizer } from "@/lib/auth/identity";
import { getDatabase } from "@/server/db/client";
import { drops } from "@/server/db/schema";
import { launchSchema, type LaunchErrors, type Launch } from "@/lib/drops";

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
  status: drops.status,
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
