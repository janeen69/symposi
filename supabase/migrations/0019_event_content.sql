CREATE TABLE "faq_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"title" text NOT NULL,
	CONSTRAINT "faq_groups_event_id_id_key" UNIQUE("event_id","id"),
	CONSTRAINT "faq_groups_sort_order_check" CHECK ("faq_groups"."sort_order" >= 0),
	CONSTRAINT "faq_groups_title_check" CHECK ("faq_groups"."title" ~ '[^[:space:]]' and char_length("faq_groups"."title") <= 120)
);
--> statement-breakpoint
ALTER TABLE "faq_groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "faq_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"group_id" uuid NOT NULL,
	"question" text NOT NULL,
	"answer_md" text NOT NULL,
	CONSTRAINT "faq_entries_sort_order_check" CHECK ("faq_entries"."sort_order" >= 0),
	CONSTRAINT "faq_entries_question_check" CHECK ("faq_entries"."question" ~ '[^[:space:]]' and char_length("faq_entries"."question") <= 300),
	CONSTRAINT "faq_entries_answer_check" CHECK ("faq_entries"."answer_md" ~ '[^[:space:]]' and char_length("faq_entries"."answer_md") <= 10000)
);
--> statement-breakpoint
ALTER TABLE "faq_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "venues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"notes_md" text,
	CONSTRAINT "venues_sort_order_check" CHECK ("venues"."sort_order" >= 0),
	CONSTRAINT "venues_name_check" CHECK ("venues"."name" ~ '[^[:space:]]' and char_length("venues"."name") <= 120),
	CONSTRAINT "venues_address_check" CHECK ("venues"."address" is null or ("venues"."address" ~ '[^[:space:]]' and char_length("venues"."address") <= 500)),
	CONSTRAINT "venues_notes_check" CHECK ("venues"."notes_md" is null or ("venues"."notes_md" ~ '[^[:space:]]' and char_length("venues"."notes_md") <= 10000))
);
--> statement-breakpoint
ALTER TABLE "venues" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "info_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"body_md" text NOT NULL,
	CONSTRAINT "info_pages_event_id_slug_key" UNIQUE("event_id","slug"),
	CONSTRAINT "info_pages_sort_order_check" CHECK ("info_pages"."sort_order" >= 0),
	CONSTRAINT "info_pages_slug_check" CHECK ("info_pages"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length("info_pages"."slug") <= 60),
	CONSTRAINT "info_pages_title_check" CHECK ("info_pages"."title" ~ '[^[:space:]]' and char_length("info_pages"."title") <= 160),
	CONSTRAINT "info_pages_body_check" CHECK ("info_pages"."body_md" ~ '[^[:space:]]' and char_length("info_pages"."body_md") <= 20000)
);
--> statement-breakpoint
ALTER TABLE "info_pages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "faq_groups" ADD CONSTRAINT "faq_groups_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faq_groups" ADD CONSTRAINT "faq_groups_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faq_entries" ADD CONSTRAINT "faq_entries_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faq_entries" ADD CONSTRAINT "faq_entries_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faq_entries" ADD CONSTRAINT "faq_entries_group_fk" FOREIGN KEY ("event_id","group_id") REFERENCES "public"."faq_groups"("event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venues" ADD CONSTRAINT "venues_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venues" ADD CONSTRAINT "venues_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "info_pages" ADD CONSTRAINT "info_pages_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "info_pages" ADD CONSTRAINT "info_pages_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "faq_groups_event_id_idx" ON "faq_groups" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "faq_groups_organisation_id_idx" ON "faq_groups" USING btree ("organisation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "faq_groups_event_title_key" ON "faq_groups" USING btree ("event_id",lower(btrim("title", ' ' || chr(9) || chr(10) || chr(13))));--> statement-breakpoint
CREATE INDEX "faq_entries_event_id_idx" ON "faq_entries" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "faq_entries_organisation_id_idx" ON "faq_entries" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "faq_entries_event_group_idx" ON "faq_entries" USING btree ("event_id","group_id");--> statement-breakpoint
CREATE INDEX "venues_event_id_idx" ON "venues" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "venues_organisation_id_idx" ON "venues" USING btree ("organisation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "venues_event_name_key" ON "venues" USING btree ("event_id",lower(btrim("name", ' ' || chr(9) || chr(10) || chr(13))));--> statement-breakpoint
CREATE INDEX "info_pages_event_id_idx" ON "info_pages" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "info_pages_organisation_id_idx" ON "info_pages" USING btree ("organisation_id");--> statement-breakpoint
CREATE POLICY "faq_groups_select" ON "faq_groups" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("faq_groups"."event_id") or ("faq_groups"."is_published" and exists (select 1 from public.events e where e.id = "faq_groups"."event_id")));--> statement-breakpoint
CREATE POLICY "faq_groups_insert" ON "faq_groups" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("faq_groups"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "faq_groups_update" ON "faq_groups" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("faq_groups"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("faq_groups"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "faq_groups_delete" ON "faq_groups" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("faq_groups"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "faq_entries_select" ON "faq_entries" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("faq_entries"."event_id") or ("faq_entries"."is_published" and exists (select 1 from public.events e where e.id = "faq_entries"."event_id") and exists (select 1 from public.faq_groups g where g.id = "faq_entries"."group_id")));--> statement-breakpoint
CREATE POLICY "faq_entries_insert" ON "faq_entries" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("faq_entries"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "faq_entries_update" ON "faq_entries" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("faq_entries"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("faq_entries"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "faq_entries_delete" ON "faq_entries" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("faq_entries"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "venues_select" ON "venues" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("venues"."event_id") or ("venues"."is_published" and exists (select 1 from public.events e where e.id = "venues"."event_id")));--> statement-breakpoint
CREATE POLICY "venues_insert" ON "venues" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("venues"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "venues_update" ON "venues" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("venues"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("venues"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "venues_delete" ON "venues" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("venues"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "info_pages_select" ON "info_pages" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("info_pages"."event_id") or ("info_pages"."is_published" and exists (select 1 from public.events e where e.id = "info_pages"."event_id")));--> statement-breakpoint
CREATE POLICY "info_pages_insert" ON "info_pages" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("info_pages"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "info_pages_update" ON "info_pages" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("info_pages"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("info_pages"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "info_pages_delete" ON "info_pages" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("info_pages"."event_id", 'organiser_editor'));