CREATE TABLE "sponsors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sponsors_event_id_id_key" UNIQUE("event_id","id")
);
--> statement-breakpoint
ALTER TABLE "sponsors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sponsor_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"sponsor_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sponsor_memberships_sponsor_id_user_id_key" UNIQUE("sponsor_id","user_id"),
	CONSTRAINT "sponsor_memberships_role_check" CHECK ("sponsor_memberships"."role" in ('team_lead', 'marketing_lead', 'booth_staff'))
);
--> statement-breakpoint
ALTER TABLE "sponsor_memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sponsors" ADD CONSTRAINT "sponsors_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsor_memberships" ADD CONSTRAINT "sponsor_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsor_memberships" ADD CONSTRAINT "sponsor_memberships_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsor_memberships" ADD CONSTRAINT "sponsor_memberships_sponsor_fk" FOREIGN KEY ("event_id","sponsor_id") REFERENCES "public"."sponsors"("event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsor_memberships" ADD CONSTRAINT "sponsor_memberships_event_membership_fk" FOREIGN KEY ("event_id","user_id") REFERENCES "public"."event_memberships"("event_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sponsors_event_id_idx" ON "sponsors" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "sponsors_organisation_id_idx" ON "sponsors" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "sponsor_memberships_event_id_idx" ON "sponsor_memberships" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "sponsor_memberships_sponsor_id_idx" ON "sponsor_memberships" USING btree ("sponsor_id");--> statement-breakpoint
CREATE INDEX "sponsor_memberships_user_id_idx" ON "sponsor_memberships" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sponsor_memberships_organisation_id_idx" ON "sponsor_memberships" USING btree ("organisation_id");--> statement-breakpoint
CREATE POLICY "sponsors_select" ON "sponsors" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_event_member("sponsors"."event_id") or private.is_organiser("sponsors"."event_id"));--> statement-breakpoint
CREATE POLICY "sponsors_insert_organisers" ON "sponsors" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("sponsors"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "sponsors_update_organisers" ON "sponsors" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("sponsors"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("sponsors"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "sponsors_delete_organisers" ON "sponsors" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("sponsors"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "sponsor_memberships_select" ON "sponsor_memberships" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("sponsor_memberships"."user_id" = (select auth.uid()) or private.is_sponsor_member("sponsor_memberships"."sponsor_id") or private.is_organiser("sponsor_memberships"."event_id"));--> statement-breakpoint
CREATE POLICY "sponsor_memberships_insert_organisers" ON "sponsor_memberships" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("sponsor_memberships"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "sponsor_memberships_update_organisers" ON "sponsor_memberships" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("sponsor_memberships"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("sponsor_memberships"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "sponsor_memberships_delete_organisers" ON "sponsor_memberships" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("sponsor_memberships"."event_id", 'organiser_editor'));