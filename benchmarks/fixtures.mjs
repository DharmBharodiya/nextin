const uuid = value => typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);

export function validateFixturePlan(plan) {
  if (!uuid(plan?.id) || !uuid(plan.ownerId) || !/^nextin-bench-[a-z0-9-]{8,64}$/.test(plan.slug) || plan.slug.length > 80 ||
      !["empty", "waiting", "claims", "polling"].includes(plan.mode) ||
      !Array.isArray(plan.visitorIds) || plan.visitorIds.length > 1000 ||
      plan.visitorIds.some(id => !uuid(id) || id === plan.ownerId) || new Set(plan.visitorIds).size !== plan.visitorIds.length ||
      (plan.mode === "empty" && plan.visitorIds.length !== 0) ||
      (plan.mode === "claims" && plan.visitorIds.length !== 1) ||
      (["waiting", "polling"].includes(plan.mode) && plan.visitorIds.length < 3))
    throw new Error("Invalid scoped benchmark fixture plan.");
}

// Caller must hold explicit target/setup approval. No Auth identities are fabricated here.
// All seed writes are one transaction using the real constraints and transition functions.
export async function seedBenchmarkDrop(database, plan) {
  validateFixturePlan(plan);
  return database.begin(async sql => {
    const third = Math.floor(plan.visitorIds.length / 3);
    const capacity = plan.mode === "waiting" ? plan.visitorIds.length : plan.mode === "polling" ? third * 2 : 1;
    const status = plan.mode === "waiting" ? "paused" : "live";
    await sql`insert into public.drops (id,owner_id,slug,title,description,capacity,starts_at,status,offer_ttl_seconds,next_entry_number)
      values (${plan.id},${plan.ownerId},${plan.slug},'Nextin isolated benchmark','Run-scoped test data',${capacity},
      clock_timestamp() - interval '1 day',${status},600,${plan.visitorIds.length + 1})`;
    if (plan.visitorIds.length) {
      const rows = plan.visitorIds.map((id, index) => ({ drop_id: plan.id, visitor_id: id, entry_number: index + 1 }));
      await sql`insert into public.queue_entries ${sql(rows, "drop_id", "visitor_id", "entry_number")}`;
    }
    if (["claims", "polling"].includes(plan.mode)) await sql`select public.nextin_process_admission(${plan.id}::uuid, true)`;
    if (plan.mode === "polling") {
      const offers = await sql`select o.id, e.visitor_id from public.admission_offers o
        join public.queue_entries e on e.id = o.queue_entry_id where o.drop_id = ${plan.id}
        order by e.entry_number limit ${third}`;
      for (const offer of offers) {
        const [row] = await sql`select public.nextin_claim_offer(${offer.id}::uuid, ${offer.visitor_id}::uuid) as result`;
        if (!row.result.created) throw new Error("Failed to seed a real confirmed benchmark cohort.");
      }
    }
    const entries = await sql`select id, visitor_id from public.queue_entries where drop_id = ${plan.id} order by entry_number`;
    const offers = plan.mode === "claims" ? await sql`select id from public.admission_offers where drop_id = ${plan.id}` : [];
    return { id: plan.id, slug: plan.slug, capacity, offerId: offers[0]?.id, entries };
  });
}

// Cleanup is limited to a recorded ID, owner AND exact run slug. Never truncate/reset.
export async function removeBenchmarkDrop(database, plan) {
  validateFixturePlan(plan);
  return database`delete from public.drops where id = ${plan.id} and owner_id = ${plan.ownerId} and slug = ${plan.slug} returning id`;
}
