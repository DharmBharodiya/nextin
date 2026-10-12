CREATE TYPE "public"."queue_status" AS ENUM('waiting');--> statement-breakpoint
CREATE TABLE "queue_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"drop_id" uuid NOT NULL,
	"visitor_id" uuid NOT NULL,
	"entry_number" integer NOT NULL,
	"status" "queue_status" DEFAULT 'waiting' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "queue_entries_drop_visitor_unique" UNIQUE("drop_id","visitor_id"),
	CONSTRAINT "queue_entries_drop_number_unique" UNIQUE("drop_id","entry_number"),
	CONSTRAINT "queue_entries_number_positive" CHECK ("queue_entries"."entry_number" > 0)
);
--> statement-breakpoint
ALTER TABLE "queue_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "drops" ADD COLUMN "next_entry_number" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_drop_id_drops_id_fk" FOREIGN KEY ("drop_id") REFERENCES "public"."drops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_visitor_id_users_id_fk" FOREIGN KEY ("visitor_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "queue_entries_drop_status_number_idx" ON "queue_entries" USING btree ("drop_id","status","entry_number");--> statement-breakpoint
ALTER TABLE "drops" ADD CONSTRAINT "drops_next_entry_positive" CHECK ("drops"."next_entry_number" > 0);--> statement-breakpoint
CREATE POLICY "queue_entries_visitor_read" ON "queue_entries" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select auth.uid()) = "queue_entries"."visitor_id");
--> statement-breakpoint
REVOKE ALL ON TABLE public.queue_entries FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON TABLE public.queue_entries TO authenticated;
--> statement-breakpoint
CREATE FUNCTION public.nextin_queue_entry_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.drop_id IS DISTINCT FROM OLD.drop_id
     OR NEW.visitor_id IS DISTINCT FROM OLD.visitor_id
     OR NEW.entry_number IS DISTINCT FROM OLD.entry_number
     OR NEW.joined_at IS DISTINCT FROM OLD.joined_at THEN
    RAISE EXCEPTION 'Queue identity and assigned number are immutable' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER queue_entries_immutable BEFORE UPDATE ON public.queue_entries
FOR EACH ROW EXECUTE FUNCTION public.nextin_queue_entry_immutable();
