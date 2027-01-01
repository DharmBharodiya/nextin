-- Keep the shared drop mutex inside PostgreSQL rather than across client round trips.
-- Only trusted server callers may supply the independently verified visitor ID.
CREATE FUNCTION public.nextin_join_queue(p_slug text, p_visitor_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  v_drop public.drops%ROWTYPE;
  v_entry public.queue_entries%ROWTYPE;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Queue writes require READ COMMITTED isolation' USING ERRCODE = '25001';
  END IF;

  SELECT * INTO v_drop FROM public.drops
    WHERE slug = p_slug AND status <> 'draft' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('code', 'launch_not_found'); END IF;

  -- Check after the lock, before eligibility/counter changes: closed-launch retries
  -- still return their original entry, including at the integer counter limit.
  SELECT * INTO v_entry FROM public.queue_entries
    WHERE drop_id = v_drop.id AND visitor_id = p_visitor_id;
  IF FOUND THEN
    RETURN jsonb_build_object('entry', jsonb_build_object(
      'id', v_entry.id, 'entry_number', v_entry.entry_number,
      'status', v_entry.status, 'joined_at', v_entry.joined_at), 'created', false);
  END IF;

  IF v_drop.status NOT IN ('scheduled', 'live') OR v_drop.starts_at > clock_timestamp()
     OR (SELECT count(*) FROM public.claims WHERE drop_id = v_drop.id) >= v_drop.capacity THEN
    RETURN jsonb_build_object('code', 'queue_not_open');
  END IF;
  IF v_drop.next_entry_number >= 2147483647 THEN
    RETURN jsonb_build_object('code', 'queue_limit');
  END IF;

  UPDATE public.drops SET next_entry_number = v_drop.next_entry_number + 1 WHERE id = v_drop.id;
  INSERT INTO public.queue_entries (drop_id, visitor_id, entry_number, status)
    VALUES (v_drop.id, p_visitor_id, v_drop.next_entry_number, 'waiting') RETURNING * INTO v_entry;
  RETURN jsonb_build_object('entry', jsonb_build_object(
    'id', v_entry.id, 'entry_number', v_entry.entry_number,
    'status', v_entry.status, 'joined_at', v_entry.joined_at), 'created', true);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.nextin_join_queue(text, uuid) FROM PUBLIC, anon, authenticated;
