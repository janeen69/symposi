CREATE TABLE "rooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"venue_id" uuid,
	CONSTRAINT "rooms_event_id_id_key" UNIQUE("event_id","id"),
	CONSTRAINT "rooms_sort_order_check" CHECK ("rooms"."sort_order" >= 0),
	CONSTRAINT "rooms_name_check" CHECK ("rooms"."name" ~ '[^[:space:]]' and char_length("rooms"."name") <= 80)
);
--> statement-breakpoint
ALTER TABLE "rooms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "session_speakers" (
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"speaker_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_speakers_pkey" PRIMARY KEY("session_id","speaker_id"),
	CONSTRAINT "session_speakers_sort_order_check" CHECK ("session_speakers"."sort_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "session_speakers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "session_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "session_types_event_id_id_key" UNIQUE("event_id","id"),
	CONSTRAINT "session_types_sort_order_check" CHECK ("session_types"."sort_order" >= 0),
	CONSTRAINT "session_types_name_check" CHECK ("session_types"."name" ~ '[^[:space:]]' and char_length("session_types"."name") <= 80)
);
--> statement-breakpoint
ALTER TABLE "session_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"title" text NOT NULL,
	"abstract_md" text,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"room_id" uuid,
	"track_id" uuid,
	"session_type_id" uuid,
	CONSTRAINT "sessions_event_id_id_key" UNIQUE("event_id","id"),
	CONSTRAINT "sessions_sort_order_check" CHECK ("sessions"."sort_order" >= 0),
	CONSTRAINT "sessions_title_check" CHECK ("sessions"."title" ~ '[^[:space:]]' and char_length("sessions"."title") <= 160),
	CONSTRAINT "sessions_abstract_check" CHECK ("sessions"."abstract_md" is null or ("sessions"."abstract_md" ~ '[^[:space:]]' and char_length("sessions"."abstract_md") <= 10000)),
	CONSTRAINT "sessions_time_check" CHECK ("sessions"."end_at" > "sessions"."start_at")
);
--> statement-breakpoint
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "speakers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"job_title" text,
	"company" text,
	"bio_md" text,
	CONSTRAINT "speakers_event_id_id_key" UNIQUE("event_id","id"),
	CONSTRAINT "speakers_sort_order_check" CHECK ("speakers"."sort_order" >= 0),
	CONSTRAINT "speakers_name_check" CHECK ("speakers"."name" ~ '[^[:space:]]' and char_length("speakers"."name") <= 120),
	CONSTRAINT "speakers_job_title_check" CHECK ("speakers"."job_title" is null or ("speakers"."job_title" ~ '[^[:space:]]' and char_length("speakers"."job_title") <= 120)),
	CONSTRAINT "speakers_company_check" CHECK ("speakers"."company" is null or ("speakers"."company" ~ '[^[:space:]]' and char_length("speakers"."company") <= 120)),
	CONSTRAINT "speakers_bio_check" CHECK ("speakers"."bio_md" is null or ("speakers"."bio_md" ~ '[^[:space:]]' and char_length("speakers"."bio_md") <= 5000))
);
--> statement-breakpoint
ALTER TABLE "speakers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tracks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "tracks_event_id_id_key" UNIQUE("event_id","id"),
	CONSTRAINT "tracks_sort_order_check" CHECK ("tracks"."sort_order" >= 0),
	CONSTRAINT "tracks_name_check" CHECK ("tracks"."name" ~ '[^[:space:]]' and char_length("tracks"."name") <= 80)
);
--> statement-breakpoint
ALTER TABLE "tracks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_speakers" ADD CONSTRAINT "session_speakers_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_speakers" ADD CONSTRAINT "session_speakers_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_speakers" ADD CONSTRAINT "session_speakers_session_fk" FOREIGN KEY ("event_id","session_id") REFERENCES "public"."sessions"("event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_speakers" ADD CONSTRAINT "session_speakers_speaker_fk" FOREIGN KEY ("event_id","speaker_id") REFERENCES "public"."speakers"("event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_types" ADD CONSTRAINT "session_types_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_types" ADD CONSTRAINT "session_types_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "speakers" ADD CONSTRAINT "speakers_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "speakers" ADD CONSTRAINT "speakers_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracks" ADD CONSTRAINT "tracks_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracks" ADD CONSTRAINT "tracks_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rooms_event_id_idx" ON "rooms" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "rooms_organisation_id_idx" ON "rooms" USING btree ("organisation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rooms_event_name_key" ON "rooms" USING btree ("event_id",lower(btrim("name", ' ' || chr(9) || chr(10) || chr(13))));--> statement-breakpoint
CREATE INDEX "rooms_event_venue_idx" ON "rooms" USING btree ("event_id","venue_id");--> statement-breakpoint
CREATE INDEX "session_speakers_event_id_idx" ON "session_speakers" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "session_speakers_organisation_id_idx" ON "session_speakers" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "session_speakers_speaker_idx" ON "session_speakers" USING btree ("event_id","speaker_id");--> statement-breakpoint
CREATE INDEX "session_types_event_id_idx" ON "session_types" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "session_types_organisation_id_idx" ON "session_types" USING btree ("organisation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "session_types_event_name_key" ON "session_types" USING btree ("event_id",lower(btrim("name", ' ' || chr(9) || chr(10) || chr(13))));--> statement-breakpoint
CREATE INDEX "sessions_event_id_idx" ON "sessions" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "sessions_organisation_id_idx" ON "sessions" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "sessions_event_start_idx" ON "sessions" USING btree ("event_id","start_at");--> statement-breakpoint
CREATE INDEX "speakers_event_id_idx" ON "speakers" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "speakers_organisation_id_idx" ON "speakers" USING btree ("organisation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "speakers_event_name_key" ON "speakers" USING btree ("event_id",lower(btrim("name", ' ' || chr(9) || chr(10) || chr(13))));--> statement-breakpoint
CREATE INDEX "tracks_event_id_idx" ON "tracks" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "tracks_organisation_id_idx" ON "tracks" USING btree ("organisation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tracks_event_name_key" ON "tracks" USING btree ("event_id",lower(btrim("name", ' ' || chr(9) || chr(10) || chr(13))));--> statement-breakpoint
ALTER TABLE "venues" ADD CONSTRAINT "venues_event_id_id_key" UNIQUE("event_id","id");--> statement-breakpoint
CREATE POLICY "rooms_select" ON "rooms" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("rooms"."event_id") or exists (select 1 from public.events e where e.id = "rooms"."event_id"));--> statement-breakpoint
CREATE POLICY "rooms_insert" ON "rooms" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("rooms"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "rooms_update" ON "rooms" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("rooms"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("rooms"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "rooms_delete" ON "rooms" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("rooms"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "session_speakers_select" ON "session_speakers" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("session_speakers"."event_id") or (exists (select 1 from public.sessions s where s.id = "session_speakers"."session_id") and exists (select 1 from public.speakers p where p.id = "session_speakers"."speaker_id")));--> statement-breakpoint
CREATE POLICY "session_speakers_insert" ON "session_speakers" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("session_speakers"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "session_speakers_update" ON "session_speakers" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("session_speakers"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("session_speakers"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "session_speakers_delete" ON "session_speakers" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("session_speakers"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "session_types_select" ON "session_types" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("session_types"."event_id") or exists (select 1 from public.events e where e.id = "session_types"."event_id"));--> statement-breakpoint
CREATE POLICY "session_types_insert" ON "session_types" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("session_types"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "session_types_update" ON "session_types" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("session_types"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("session_types"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "session_types_delete" ON "session_types" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("session_types"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "sessions_select" ON "sessions" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("sessions"."event_id") or ("sessions"."is_published" and exists (select 1 from public.events e where e.id = "sessions"."event_id")));--> statement-breakpoint
CREATE POLICY "sessions_insert" ON "sessions" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("sessions"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "sessions_update" ON "sessions" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("sessions"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("sessions"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "sessions_delete" ON "sessions" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("sessions"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "speakers_select" ON "speakers" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("speakers"."event_id") or ("speakers"."is_published" and exists (select 1 from public.events e where e.id = "speakers"."event_id")));--> statement-breakpoint
CREATE POLICY "speakers_insert" ON "speakers" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("speakers"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "speakers_update" ON "speakers" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("speakers"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("speakers"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "speakers_delete" ON "speakers" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("speakers"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "tracks_select" ON "tracks" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("tracks"."event_id") or exists (select 1 from public.events e where e.id = "tracks"."event_id"));--> statement-breakpoint
CREATE POLICY "tracks_insert" ON "tracks" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("tracks"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "tracks_update" ON "tracks" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("tracks"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("tracks"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "tracks_delete" ON "tracks" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("tracks"."event_id", 'organiser_editor'));