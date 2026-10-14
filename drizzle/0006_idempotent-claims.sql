CREATE FUNCTION public.nextin_claim_offer(p_offer_id uuid, p_visitor_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  v_drop_id uuid; v_entry_id uuid; v_drop public.drops%ROWTYPE;
  v_offer public.admission_offers%ROWTYPE; v_claim public.claims%ROWTYPE;
  v_now timestamptz;
BEGIN
  -- Derive the resource from the verified recipient before acquiring locks.
  SELECT o.drop_id INTO v_drop_id FROM public.admission_offers o
  JOIN public.queue_entries e ON e.id = o.queue_entry_id AND e.drop_id = o.drop_id
  WHERE o.id = p_offer_id AND e.visitor_id = p_visitor_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('code', 'offer_not_found'); END IF;
  SELECT * INTO v_drop FROM public.drops WHERE id = v_drop_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('code', 'offer_not_found'); END IF;
  SELECT e.id INTO v_entry_id FROM public.queue_entries e
  JOIN public.admission_offers o ON o.queue_entry_id = e.id
  WHERE o.id = p_offer_id AND e.visitor_id = p_visitor_id AND e.drop_id = v_drop_id
  FOR UPDATE OF e;
  IF NOT FOUND THEN RETURN jsonb_build_object('code', 'offer_not_found'); END IF;
  SELECT * INTO v_offer FROM public.admission_offers WHERE id = p_offer_id FOR UPDATE;
  SELECT * INTO v_claim FROM public.claims WHERE offer_id = p_offer_id;
  IF FOUND THEN
    RETURN jsonb_build_object('claim', to_jsonb(v_claim), 'created', false);
  END IF;
  PERFORM public.nextin_process_admission(v_drop_id, false);
  SELECT * INTO v_offer FROM public.admission_offers WHERE id = p_offer_id;
  IF v_drop.status IN ('draft', 'ended') THEN RETURN jsonb_build_object('code', 'launch_closed'); END IF;
  v_now := clock_timestamp();
  IF v_offer.status <> 'active' OR v_offer.expires_at <= v_now THEN
    PERFORM public.nextin_process_admission(v_drop_id, true);
    RETURN jsonb_build_object('code', 'offer_expired');
  END IF;
  UPDATE public.admission_offers SET status = 'claimed', claimed_at = v_now WHERE id = p_offer_id;
  UPDATE public.queue_entries SET status = 'confirmed' WHERE id = v_entry_id;
  INSERT INTO public.claims (drop_id, queue_entry_id, offer_id, confirmed_at)
  VALUES (v_drop_id, v_entry_id, p_offer_id, v_now) RETURNING * INTO v_claim;
  RETURN jsonb_build_object('claim', to_jsonb(v_claim), 'created', true);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.nextin_claim_offer(uuid, uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE FUNCTION public.nextin_claim_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Confirmed claims are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER claims_immutable BEFORE UPDATE ON public.claims
FOR EACH ROW EXECUTE FUNCTION public.nextin_claim_immutable();
