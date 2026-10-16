export async function inspectInventory(database, drop) {
  const [row] = await database`select d.capacity, d.next_entry_number,
    (select count(*)::int from public.queue_entries e where e.drop_id = d.id) as entries,
    (select count(distinct visitor_id)::int from public.queue_entries e where e.drop_id = d.id) as visitors,
    (select count(distinct entry_number)::int from public.queue_entries e where e.drop_id = d.id) as numbers,
    (select coalesce(max(entry_number),0)::int from public.queue_entries e where e.drop_id = d.id) as max_number,
    (select count(*)::int from public.queue_entries e where e.drop_id = d.id and e.status = 'waiting') as waiting,
    (select count(*)::int from public.queue_entries e where e.drop_id = d.id and e.status = 'offered') as offered,
    (select count(*)::int from public.queue_entries e where e.drop_id = d.id and e.status = 'confirmed') as confirmed,
    (select count(*)::int from public.admission_offers o where o.drop_id = d.id) as offers,
    (select count(*)::int from public.admission_offers o where o.drop_id = d.id and o.status = 'active') as active,
    (select count(*)::int from public.claims c where c.drop_id = d.id) as claims,
    (select count(distinct offer_id)::int from public.claims c where c.drop_id = d.id) as claimed_offers,
    (select count(distinct queue_entry_id)::int from public.claims c where c.drop_id = d.id) as claimed_entries,
    (select count(*)::int from public.claims c join public.admission_offers o on o.id = c.offer_id
      join public.queue_entries e on e.id = c.queue_entry_id where c.drop_id = d.id and
      (o.status <> 'claimed' or e.status <> 'confirmed' or c.confirmed_at <> o.claimed_at or c.confirmed_at >= o.expires_at)) as invalid_claims,
    (select count(*)::int from public.queue_entries e where e.drop_id = d.id and e.status in ('offered','confirmed')
      and exists(select 1 from public.queue_entries ahead where ahead.drop_id = d.id and ahead.status = 'waiting' and ahead.entry_number < e.entry_number)) as fifo_violations
    from public.drops d where d.id = ${drop.id} and d.owner_id = ${drop.ownerId} and d.slug = ${drop.slug}`;
  if (!row) throw new Error("Recorded benchmark fixture no longer exists.");
  return row;
}

export function assertInventory(row) {
  if (row.active + row.claims > row.capacity || row.entries !== row.visitors || row.entries !== row.numbers ||
      row.max_number !== row.entries || row.next_entry_number !== row.max_number + 1 || row.claims !== row.claimed_offers || row.claims !== row.claimed_entries ||
      row.claims !== row.confirmed || row.invalid_claims !== 0 || row.fifo_violations !== 0)
    throw new Error("Benchmark inventory invariant failed; stop load and retain scoped evidence.");
}

export async function observeDatabase(database) {
  const [row] = await database`select statement_timestamp() as sampled_at,
    (select count(*)::int from pg_stat_activity where datname = current_database() and application_name <> 'nextin-benchmark' and state = 'active') as active_backends,
    (select count(*)::int from pg_stat_activity where datname = current_database() and application_name <> 'nextin-benchmark' and wait_event_type = 'Lock') as lock_waiters,
    (select count(*)::int from pg_stat_activity where datname = current_database() and application_name <> 'nextin-benchmark' and cardinality(pg_blocking_pids(pid)) > 0) as blocked_backends,
    xact_commit, xact_rollback, deadlocks, temp_bytes, blks_read, blks_hit
    from pg_stat_database where datname = current_database()`;
  return row;
}
