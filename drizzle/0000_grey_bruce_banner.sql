CREATE TYPE "public"."drop_status" AS ENUM('draft', 'scheduled', 'live', 'paused', 'ended');--> statement-breakpoint
CREATE TYPE "public"."visual_theme" AS ENUM('minimal', 'editorial', 'poster');--> statement-breakpoint
CREATE TABLE "drops" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"slug" varchar(80) NOT NULL,
	"title" varchar(120) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"capacity" integer NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"status" "drop_status" DEFAULT 'draft' NOT NULL,
	"visual_theme" "visual_theme" DEFAULT 'minimal' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "drops_slug_unique" UNIQUE("slug"),
	CONSTRAINT "drops_capacity_positive" CHECK ("drops"."capacity" > 0),
	CONSTRAINT "drops_slug_format" CHECK ("drops"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "drops_title_nonempty" CHECK (length(btrim("drops"."title")) > 0),
	CONSTRAINT "drops_description_length" CHECK (length("drops"."description") <= 2000),
	CONSTRAINT "drops_start_finite" CHECK (isfinite("drops"."starts_at"))
);
--> statement-breakpoint
ALTER TABLE "drops" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "drops" ADD CONSTRAINT "drops_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "drops_owner_created_idx" ON "drops" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE POLICY "drops_owner_access" ON "drops" AS PERMISSIVE FOR ALL TO "authenticated" USING ((select auth.uid()) = "drops"."owner_id") WITH CHECK ((select auth.uid()) = "drops"."owner_id");