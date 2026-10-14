CREATE TYPE "public"."offer_status" AS ENUM('active', 'claimed', 'expired');--> statement-breakpoint
ALTER TYPE "public"."queue_status" ADD VALUE 'offered';--> statement-breakpoint
ALTER TYPE "public"."queue_status" ADD VALUE 'confirmed';--> statement-breakpoint
ALTER TYPE "public"."queue_status" ADD VALUE 'expired';--> statement-breakpoint
CREATE TABLE "admission_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"drop_id" uuid NOT NULL,
	"queue_entry_id" uuid NOT NULL,
	"status" "offer_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"claimed_at" timestamp with time zone,
	CONSTRAINT "offers_id_entry_drop_unique" UNIQUE("id","queue_entry_id","drop_id"),
	CONSTRAINT "offers_finite_times" CHECK (isfinite("admission_offers"."created_at") and isfinite("admission_offers"."expires_at") and "admission_offers"."expires_at" > "admission_offers"."created_at"),
	CONSTRAINT "offers_claimed_time" CHECK (("admission_offers"."status" = 'claimed' and "admission_offers"."claimed_at" is not null and "admission_offers"."claimed_at" >= "admission_offers"."created_at" and "admission_offers"."claimed_at" < "admission_offers"."expires_at") or ("admission_offers"."status" <> 'claimed' and "admission_offers"."claimed_at" is null))
);
--> statement-breakpoint
ALTER TABLE "admission_offers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"drop_id" uuid NOT NULL,
	"queue_entry_id" uuid NOT NULL,
	"offer_id" uuid NOT NULL,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reference_code" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "claims_queue_entry_id_unique" UNIQUE("queue_entry_id"),
	CONSTRAINT "claims_offer_id_unique" UNIQUE("offer_id"),
	CONSTRAINT "claims_reference_code_unique" UNIQUE("reference_code"),
	CONSTRAINT "claims_time_finite" CHECK (isfinite("claims"."confirmed_at"))
);
--> statement-breakpoint
ALTER TABLE "claims" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "drops" ADD COLUMN "offer_ttl_seconds" integer DEFAULT 300 NOT NULL;--> statement-breakpoint
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_id_drop_unique" UNIQUE("id","drop_id");--> statement-breakpoint
ALTER TABLE "admission_offers" ADD CONSTRAINT "admission_offers_drop_id_drops_id_fk" FOREIGN KEY ("drop_id") REFERENCES "public"."drops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admission_offers" ADD CONSTRAINT "offers_entry_drop_fk" FOREIGN KEY ("queue_entry_id","drop_id") REFERENCES "public"."queue_entries"("id","drop_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_drop_id_drops_id_fk" FOREIGN KEY ("drop_id") REFERENCES "public"."drops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_offer_entry_drop_fk" FOREIGN KEY ("offer_id","queue_entry_id","drop_id") REFERENCES "public"."admission_offers"("id","queue_entry_id","drop_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "offers_one_active_entry_idx" ON "admission_offers" USING btree ("queue_entry_id") WHERE "admission_offers"."status" = 'active';--> statement-breakpoint
CREATE INDEX "offers_drop_status_expiry_idx" ON "admission_offers" USING btree ("drop_id","status","expires_at");--> statement-breakpoint
CREATE INDEX "claims_drop_confirmed_idx" ON "claims" USING btree ("drop_id","confirmed_at");--> statement-breakpoint
ALTER TABLE "drops" ADD CONSTRAINT "drops_offer_ttl_valid" CHECK ("drops"."offer_ttl_seconds" between 1 and 3600);--> statement-breakpoint
CREATE POLICY "offers_visitor_read" ON "admission_offers" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (select 1 from public.queue_entries e where e.id = "admission_offers"."queue_entry_id" and e.visitor_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "claims_visitor_read" ON "claims" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (select 1 from public.queue_entries e where e.id = "claims"."queue_entry_id" and e.visitor_id = (select auth.uid())));
--> statement-breakpoint
REVOKE ALL ON TABLE public.admission_offers, public.claims FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON TABLE public.admission_offers, public.claims TO authenticated;
