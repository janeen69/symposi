CREATE TABLE "bookmarks" (
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"session_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookmarks_pkey" PRIMARY KEY("user_id","session_id")
);
--> statement-breakpoint
ALTER TABLE "bookmarks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_event_fk" FOREIGN KEY ("organisation_id","event_id") REFERENCES "public"."events"("organisation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_session_fk" FOREIGN KEY ("event_id","session_id") REFERENCES "public"."sessions"("event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookmarks_event_user_idx" ON "bookmarks" USING btree ("event_id","user_id");--> statement-breakpoint
CREATE INDEX "bookmarks_organisation_id_idx" ON "bookmarks" USING btree ("organisation_id");--> statement-breakpoint
CREATE POLICY "bookmarks_select" ON "bookmarks" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("bookmarks"."user_id" = (select auth.uid()) and exists (select 1 from public.events e where e.id = "bookmarks"."event_id"));--> statement-breakpoint
CREATE POLICY "bookmarks_insert" ON "bookmarks" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("bookmarks"."user_id" = (select auth.uid()) and exists (select 1 from public.sessions s where s.id = "bookmarks"."session_id" and s.event_id = "bookmarks"."event_id"));--> statement-breakpoint
CREATE POLICY "bookmarks_delete" ON "bookmarks" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("bookmarks"."user_id" = (select auth.uid()));