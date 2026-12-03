CREATE TABLE "organisations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organisations_slug_key" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "organisations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"timezone" text NOT NULL,
	"logo_path" text,
	"banner_path" text,
	"primary_colour" text,
	"accent_colour" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_organisation_id_id_key" UNIQUE("organisation_id","id"),
	CONSTRAINT "events_organisation_id_slug_key" UNIQUE("organisation_id","slug"),
	CONSTRAINT "events_status_check" CHECK ("events"."status" in ('draft', 'published', 'live', 'archived')),
	CONSTRAINT "events_dates_check" CHECK ("events"."end_date" >= "events"."start_date"),
	CONSTRAINT "events_timezone_check" CHECK (private.is_valid_timezone("events"."timezone")),
	CONSTRAINT "events_primary_colour_check" CHECK ("events"."primary_colour" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "events_accent_colour_check" CHECK ("events"."accent_colour" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "events_logo_path_check" CHECK ("events"."logo_path" ~ '^[A-Za-z0-9_./-]+$' and char_length("events"."logo_path") <= 500),
	CONSTRAINT "events_banner_path_check" CHECK ("events"."banner_path" ~ '^[A-Za-z0-9_./-]+$' and char_length("events"."banner_path") <= 500)
);
--> statement-breakpoint
ALTER TABLE "events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "attendee_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendee_types_organisation_id_id_key" UNIQUE("organisation_id","id"),
	CONSTRAINT "attendee_types_organisation_id_name_key" UNIQUE("organisation_id","name")
);
--> statement-breakpoint
ALTER TABLE "attendee_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "event_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"user_id" uuid,
	"email" text,
	"roles" text[] NOT NULL,
	"attendee_type_id" uuid,
	"anonymised_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_memberships_event_id_user_id_key" UNIQUE("event_id","user_id"),
	CONSTRAINT "event_memberships_roles_check" CHECK (cardinality("event_memberships"."roles") > 0 and "event_memberships"."roles" <@ array['attendee', 'speaker', 'organiser_owner', 'organiser_editor', 'organiser_viewer']::text[]),
	CONSTRAINT "event_memberships_email_lower_check" CHECK ("event_memberships"."email" = lower("event_memberships"."email")),
	CONSTRAINT "event_memberships_identity_check" CHECK ("event_memberships"."user_id" is not null or "event_memberships"."email" is not null or "event_memberships"."anonymised_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "event_memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendee_types" ADD CONSTRAINT "attendee_types_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_memberships" ADD CONSTRAINT "event_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_memberships" ADD CONSTRAINT "event_memberships_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_memberships" ADD CONSTRAINT "event_memberships_attendee_type_fk" FOREIGN KEY ("organisation_id","attendee_type_id") REFERENCES "public"."attendee_types"("organisation_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_organisation_id_idx" ON "events" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "attendee_types_organisation_id_idx" ON "attendee_types" USING btree ("organisation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_memberships_event_unlinked_email_key" ON "event_memberships" USING btree ("event_id",lower("email")) WHERE "event_memberships"."user_id" is null and "event_memberships"."email" is not null;--> statement-breakpoint
CREATE INDEX "event_memberships_event_id_idx" ON "event_memberships" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "event_memberships_user_id_idx" ON "event_memberships" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "event_memberships_organisation_id_idx" ON "event_memberships" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "event_memberships_email_idx" ON "event_memberships" USING btree (lower("email"));--> statement-breakpoint
CREATE POLICY "organisations_select_members" ON "organisations" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_org_member("organisations"."id"));--> statement-breakpoint
CREATE POLICY "events_select_organisers" ON "events" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("events"."id"));--> statement-breakpoint
CREATE POLICY "events_select_participants" ON "events" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("events"."status" in ('published', 'live') and private.is_event_member("events"."id"));--> statement-breakpoint
CREATE POLICY "events_update_organisers" ON "events" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("events"."id", 'organiser_editor')) WITH CHECK (private.is_organiser("events"."id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "attendee_types_select_members" ON "attendee_types" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_org_member("attendee_types"."organisation_id"));--> statement-breakpoint
CREATE POLICY "event_memberships_select" ON "event_memberships" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("event_memberships"."user_id" = (select auth.uid()) or private.is_organiser("event_memberships"."event_id"));