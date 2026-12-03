CREATE TABLE "event_labels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"key" text NOT NULL,
	"value" text NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_labels_event_id_key_key" UNIQUE("event_id","key"),
	CONSTRAINT "event_labels_key_check" CHECK ("event_labels"."key" ~ '^[a-z][a-z0-9_]*([.][a-z][a-z0-9_]*)+$' and char_length("event_labels"."key") <= 100),
	CONSTRAINT "event_labels_value_check" CHECK ("event_labels"."value" ~ '[^[:space:]]' and char_length("event_labels"."value") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "event_labels" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "event_labels" ADD CONSTRAINT "event_labels_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_labels" ADD CONSTRAINT "event_labels_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_labels_organisation_id_idx" ON "event_labels" USING btree ("organisation_id");--> statement-breakpoint
CREATE POLICY "event_labels_select" ON "event_labels" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (select 1 from public.events e where e.id = "event_labels"."event_id"));--> statement-breakpoint
CREATE POLICY "event_labels_insert" ON "event_labels" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("event_labels"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "event_labels_update" ON "event_labels" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("event_labels"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("event_labels"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "event_labels_delete" ON "event_labels" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("event_labels"."event_id", 'organiser_editor'));