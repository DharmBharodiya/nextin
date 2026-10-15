-- Cron calls the same locked processor as requests. Test calls can scope IDs.
CREATE FUNCTION public.nextin_admission_tick(p_drop_ids uuid[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE v_drop record; v_result jsonb; v_processed integer := 0;
  v_created integer := 0; v_expired integer := 0;
BEGIN
  FOR v_drop IN
    SELECT d.id FROM public.drops d
    WHERE (p_drop_ids IS NULL OR d.id = ANY(p_drop_ids)) AND (
      EXISTS (SELECT 1 FROM public.admission_offers o WHERE o.drop_id = d.id AND o.status = 'active'
        AND (o.expires_at <= statement_timestamp() OR d.status = 'ended'))
      OR (d.status IN ('live', 'scheduled') AND d.starts_at <= statement_timestamp()
        AND EXISTS (SELECT 1 FROM public.queue_entries e WHERE e.drop_id = d.id AND e.status = 'waiting')
        AND d.capacity > (SELECT count(*) FROM public.claims c WHERE c.drop_id = d.id)
          + (SELECT count(*) FROM public.admission_offers o WHERE o.drop_id = d.id AND o.status = 'active'))
    ) ORDER BY d.id LIMIT 100
  LOOP
    v_result := public.nextin_process_admission(v_drop.id, true);
    IF v_result ? 'code' THEN CONTINUE; END IF;
    v_processed := v_processed + 1;
    v_created := v_created + (v_result->>'created')::integer;
    v_expired := v_expired + (v_result->>'expired')::integer;
  END LOOP;
  -- The entire bounded tick is atomic. Errors are not suppressed: Cron records
  -- failure and the next tick safely retries the durable pre-transaction state.
  RETURN jsonb_build_object('processed', v_processed, 'created', v_created, 'expired', v_expired);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.nextin_admission_tick(uuid[]) FROM PUBLIC, anon, authenticated;
