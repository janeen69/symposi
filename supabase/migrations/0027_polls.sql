CREATE TABLE "poll_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"poll_id" uuid NOT NULL,
	"label" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "poll_options_poll_id_id_key" UNIQUE("poll_id","id"),
	CONSTRAINT "poll_options_label_check" CHECK ("poll_options"."label" ~ '[^[:space:]]' and char_length("poll_options"."label") <= 200),
	CONSTRAINT "poll_options_sort_order_check" CHECK ("poll_options"."sort_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "poll_options" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poll_votes" (
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"poll_id" uuid NOT NULL,
	"option_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "poll_votes_pkey" PRIMARY KEY("user_id","poll_id")
);
--> statement-breakpoint
ALTER TABLE "poll_votes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "polls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"session_id" uuid,
	"question" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"start_at" timestamp with time zone,
	"end_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"allow_vote_change" boolean DEFAULT false NOT NULL,
	"results_visibility" text DEFAULT 'never' NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "polls_event_id_id_key" UNIQUE("event_id","id"),
	CONSTRAINT "polls_question_check" CHECK ("polls"."question" ~ '[^[:space:]]' and char_length("polls"."question") <= 300),
	CONSTRAINT "polls_status_check" CHECK ("polls"."status" in ('draft', 'published', 'ended', 'archived')),
	CONSTRAINT "polls_results_visibility_check" CHECK ("polls"."results_visibility" in ('never', 'after_close', 'after_vote', 'always')),
	CONSTRAINT "polls_time_check" CHECK ("polls"."start_at" is null or "polls"."end_at" is null or "polls"."end_at" > "polls"."start_at")
);
--> statement-breakpoint
ALTER TABLE "polls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "poll_options" ADD CONSTRAINT "poll_options_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_options" ADD CONSTRAINT "poll_options_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_options" ADD CONSTRAINT "poll_options_poll_fk" FOREIGN KEY ("event_id","poll_id") REFERENCES "public"."polls"("event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_poll_fk" FOREIGN KEY ("event_id","poll_id") REFERENCES "public"."polls"("event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_option_fk" FOREIGN KEY ("poll_id","option_id") REFERENCES "public"."poll_options"("poll_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "polls" ADD CONSTRAINT "polls_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "polls" ADD CONSTRAINT "polls_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "poll_options_poll_sort_idx" ON "poll_options" USING btree ("poll_id","sort_order");--> statement-breakpoint
CREATE INDEX "poll_options_event_id_idx" ON "poll_options" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "poll_options_organisation_id_idx" ON "poll_options" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "poll_votes_poll_option_idx" ON "poll_votes" USING btree ("poll_id","option_id");--> statement-breakpoint
CREATE INDEX "poll_votes_event_id_idx" ON "poll_votes" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "poll_votes_organisation_id_idx" ON "poll_votes" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "polls_event_id_idx" ON "polls" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "polls_organisation_id_idx" ON "polls" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "polls_event_session_idx" ON "polls" USING btree ("event_id","session_id");--> statement-breakpoint
CREATE POLICY "poll_options_select" ON "poll_options" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("poll_options"."event_id") or (private.is_event_member("poll_options"."event_id") and exists (select 1 from public.polls p where p.id = "poll_options"."poll_id" and p.status in ('published', 'ended'))));--> statement-breakpoint
CREATE POLICY "poll_options_insert" ON "poll_options" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("poll_options"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "poll_options_update" ON "poll_options" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("poll_options"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("poll_options"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "poll_options_delete" ON "poll_options" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("poll_options"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "poll_votes_select" ON "poll_votes" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("poll_votes"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "poll_votes_insert" ON "poll_votes" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("poll_votes"."user_id" = (select auth.uid()) and private.is_event_member("poll_votes"."event_id") and exists (
      select 1 from public.polls p
      where p.id = "poll_votes"."poll_id" and p.event_id = "poll_votes"."event_id" and p.status = 'published'
        and coalesce(p.start_at, p.published_at) <= now() and (p.end_at is null or p.end_at > now())
    ));--> statement-breakpoint
CREATE POLICY "poll_votes_update" ON "poll_votes" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("poll_votes"."user_id" = (select auth.uid())) WITH CHECK ("poll_votes"."user_id" = (select auth.uid()) and private.is_event_member("poll_votes"."event_id") and exists (
      select 1 from public.polls p
      where p.id = "poll_votes"."poll_id" and p.event_id = "poll_votes"."event_id" and p.status = 'published'
        and coalesce(p.start_at, p.published_at) <= now() and (p.end_at is null or p.end_at > now())
    ) and exists (select 1 from public.polls p where p.id = "poll_votes"."poll_id" and p.allow_vote_change));--> statement-breakpoint
CREATE POLICY "polls_select" ON "polls" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_organiser("polls"."event_id") or (private.is_event_member("polls"."event_id") and "polls"."status" in ('published', 'ended')));--> statement-breakpoint
CREATE POLICY "polls_insert" ON "polls" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_organiser("polls"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "polls_update" ON "polls" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_organiser("polls"."event_id", 'organiser_editor')) WITH CHECK (private.is_organiser("polls"."event_id", 'organiser_editor'));--> statement-breakpoint
CREATE POLICY "polls_delete" ON "polls" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_organiser("polls"."event_id", 'organiser_editor'));