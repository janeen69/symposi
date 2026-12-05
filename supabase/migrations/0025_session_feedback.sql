CREATE TABLE "session_feedback" (
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"session_id" uuid NOT NULL,
	"rating" smallint NOT NULL,
	"comment" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_feedback_pkey" PRIMARY KEY("user_id","session_id"),
	CONSTRAINT "session_feedback_rating_check" CHECK ("session_feedback"."rating" between 1 and 5),
	CONSTRAINT "session_feedback_comment_check" CHECK ("session_feedback"."comment" is null or ("session_feedback"."comment" ~ '[^[:space:]]' and char_length("session_feedback"."comment") <= 2000))
);
--> statement-breakpoint
ALTER TABLE "session_feedback" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "feedback_window_hours" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "feedback_code" text DEFAULT private.new_feedback_code() NOT NULL;--> statement-breakpoint
ALTER TABLE "session_feedback" ADD CONSTRAINT "session_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_feedback" ADD CONSTRAINT "session_feedback_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_feedback" ADD CONSTRAINT "session_feedback_session_fk" FOREIGN KEY ("event_id","session_id") REFERENCES "public"."sessions"("event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "session_feedback_event_session_idx" ON "session_feedback" USING btree ("event_id","session_id");--> statement-breakpoint
CREATE INDEX "session_feedback_organisation_id_idx" ON "session_feedback" USING btree ("organisation_id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_feedback_window_check" CHECK ("events"."feedback_window_hours" between 0 and 720);--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_feedback_code_check" CHECK ("sessions"."feedback_code" ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$');--> statement-breakpoint
CREATE POLICY "session_feedback_select" ON "session_feedback" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("session_feedback"."user_id" = (select auth.uid()) or private.is_organiser("session_feedback"."event_id"));--> statement-breakpoint
CREATE POLICY "session_feedback_insert" ON "session_feedback" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("session_feedback"."user_id" = (select auth.uid())
      and private.is_event_member("session_feedback"."event_id")
      and exists (
        select 1 from public.sessions s
        where s.id = "session_feedback"."session_id" and s.event_id = "session_feedback"."event_id" and s.is_published and now() >= s.start_at
      ));--> statement-breakpoint
CREATE POLICY "session_feedback_update" ON "session_feedback" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("session_feedback"."user_id" = (select auth.uid())) WITH CHECK ("session_feedback"."user_id" = (select auth.uid())
      and private.is_event_member("session_feedback"."event_id")
      and exists (
        select 1 from public.sessions s
        where s.id = "session_feedback"."session_id" and s.event_id = "session_feedback"."event_id" and s.is_published and now() >= s.start_at
      ));