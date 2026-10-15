-- Custom SQL migration file, put your code below! --
-- Parent-row locking relies on fresh READ COMMITTED snapshots. Fail closed if
-- a trusted caller changes isolation instead of silently counting a stale view.
CREATE OR REPLACE FUNCTION public.nextin_offer_drop_lock() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Admission writes require READ COMMITTED isolation' USING ERRCODE = '25001';
  END IF;
  PERFORM 1 FROM public.drops WHERE id = NEW.drop_id FOR UPDATE;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.nextin_capacity_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_id uuid; v_capacity integer; v_occupied bigint;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Admission writes require READ COMMITTED isolation' USING ERRCODE = '25001';
  END IF;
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
