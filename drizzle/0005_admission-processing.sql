-- All application processors use the same drop-first transaction rules.
CREATE FUNCTION public.nextin_process_admission(p_drop_id uuid, p_allocate boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  v_drop public.drops%ROWTYPE;
  v_now timestamptz;
  v_occupied bigint;
  v_available integer;
  v_expired integer := 0;
  v_created integer := 0;
  v_entry record;
BEGIN
  SELECT * INTO v_drop FROM public.drops WHERE id = p_drop_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('code', 'launch_not_found'); END IF;
  v_now := clock_timestamp();
  WITH expired AS (
    UPDATE public.admission_offers SET status = 'expired'
    WHERE drop_id = p_drop_id AND status = 'active'
      AND (expires_at <= v_now OR v_drop.status = 'ended')
    RETURNING queue_entry_id
  )
  UPDATE public.queue_entries SET status = 'expired'
  WHERE id IN (SELECT queue_entry_id FROM expired) AND status = 'offered';
  GET DIAGNOSTICS v_expired = ROW_COUNT;
  SELECT (SELECT count(*) FROM public.admission_offers WHERE drop_id = p_drop_id AND status = 'active')
       + (SELECT count(*) FROM public.claims WHERE drop_id = p_drop_id) INTO v_occupied;
  v_available := greatest(0, v_drop.capacity - v_occupied)::integer;
  IF p_allocate AND v_drop.status IN ('scheduled', 'live') AND v_drop.starts_at <= clock_timestamp() THEN
    FOR v_entry IN
      SELECT e.id FROM public.queue_entries e
      WHERE e.drop_id = p_drop_id AND e.status = 'waiting'
        AND NOT EXISTS (SELECT 1 FROM public.claims c WHERE c.queue_entry_id = e.id)
        AND NOT EXISTS (SELECT 1 FROM public.admission_offers o WHERE o.queue_entry_id = e.id AND o.status = 'active')
      ORDER BY e.entry_number LIMIT least(v_available, 100) FOR UPDATE
    LOOP
      v_now := clock_timestamp();
      UPDATE public.queue_entries SET status = 'offered' WHERE id = v_entry.id;
      INSERT INTO public.admission_offers (drop_id, queue_entry_id, created_at, expires_at)
      VALUES (p_drop_id, v_entry.id, v_now, v_now + make_interval(secs => v_drop.offer_ttl_seconds));
      v_created := v_created + 1;
    END LOOP;
  END IF;
  RETURN jsonb_build_object('created', v_created, 'expired', v_expired, 'available', v_available - v_created);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.nextin_process_admission(uuid, boolean) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE FUNCTION public.nextin_offer_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.drop_id IS DISTINCT FROM OLD.drop_id
    OR NEW.queue_entry_id IS DISTINCT FROM OLD.queue_entry_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
    OR (OLD.status <> 'active' AND NEW IS DISTINCT FROM OLD) THEN
    RAISE EXCEPTION 'Offer identity, deadline and terminal state are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER admission_offers_immutable BEFORE UPDATE ON public.admission_offers
FOR EACH ROW EXECUTE FUNCTION public.nextin_offer_immutable();
--> statement-breakpoint
CREATE FUNCTION public.nextin_capacity_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_id uuid; v_capacity integer; v_occupied bigint;
BEGIN
  IF TG_TABLE_NAME = 'drops' THEN v_id := NEW.id; ELSE v_id := NEW.drop_id; END IF;
  SELECT capacity INTO v_capacity FROM public.drops WHERE id = v_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT (SELECT count(*) FROM public.admission_offers WHERE drop_id = v_id AND status = 'active')
       + (SELECT count(*) FROM public.claims WHERE drop_id = v_id) INTO v_occupied;
  IF v_occupied > v_capacity THEN
    RAISE EXCEPTION 'Admission capacity exceeded' USING ERRCODE = '23514', CONSTRAINT = 'admission_capacity';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
-- Lock on INSERT as well: even trusted direct SQL cannot commit competing offers
-- using independent snapshots. Application operations already hold this lock.
CREATE FUNCTION public.nextin_offer_drop_lock() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  PERFORM 1 FROM public.drops WHERE id = NEW.drop_id FOR UPDATE;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER admission_offers_drop_lock BEFORE INSERT ON public.admission_offers
FOR EACH ROW EXECUTE FUNCTION public.nextin_offer_drop_lock();
--> statement-breakpoint
CREATE TRIGGER claims_drop_lock BEFORE INSERT ON public.claims
FOR EACH ROW EXECUTE FUNCTION public.nextin_offer_drop_lock();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER admission_offers_capacity AFTER INSERT OR UPDATE ON public.admission_offers
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.nextin_capacity_guard();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER claims_capacity AFTER INSERT OR UPDATE ON public.claims
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.nextin_capacity_guard();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER drops_admission_capacity AFTER UPDATE ON public.drops
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.nextin_capacity_guard();
