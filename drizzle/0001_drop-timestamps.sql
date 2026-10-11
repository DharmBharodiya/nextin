CREATE FUNCTION public.nextin_drop_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER drops_updated_at BEFORE UPDATE ON public.drops
FOR EACH ROW EXECUTE FUNCTION public.nextin_drop_updated_at();
--> statement-breakpoint
REVOKE ALL ON TABLE public.drops FROM anon;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.drops TO authenticated;
