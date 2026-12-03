CREATE TABLE "profile_private" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profile_private" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"display_name" text,
	"job_title" text,
	"company" text,
	"bio" text,
	"linkedin_handle" text,
	"avatar_path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_avatar_path_check" CHECK ("profiles"."avatar_path" ~ '^[A-Za-z0-9_./-]+$' and char_length("profiles"."avatar_path") <= 500)
);
--> statement-breakpoint
ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"email" text NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_emails_email_key" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "user_emails" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "profile_private" ADD CONSTRAINT "profile_private_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_emails" ADD CONSTRAINT "user_emails_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_emails_user_id_idx" ON "user_emails" USING btree ("user_id");--> statement-breakpoint
CREATE POLICY "profile_private_select_own" ON "profile_private" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("profile_private"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "profile_private_insert_own" ON "profile_private" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("profile_private"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "profile_private_update_own" ON "profile_private" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("profile_private"."user_id" = (select auth.uid())) WITH CHECK ("profile_private"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "profile_private_delete_own" ON "profile_private" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("profile_private"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "profiles_select" ON "profiles" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("profiles"."user_id" = (select auth.uid()) or private.shares_visible_event("profiles"."user_id"));--> statement-breakpoint
CREATE POLICY "profiles_insert_own" ON "profiles" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("profiles"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "profiles_update_own" ON "profiles" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("profiles"."user_id" = (select auth.uid())) WITH CHECK ("profiles"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "profiles_delete_own" ON "profiles" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("profiles"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "user_emails_select_own" ON "user_emails" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("user_emails"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "user_emails_insert_own" ON "user_emails" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("user_emails"."user_id" = (select auth.uid()) and "user_emails"."verified_at" is null);--> statement-breakpoint
CREATE POLICY "user_emails_update_own" ON "user_emails" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("user_emails"."user_id" = (select auth.uid())) WITH CHECK ("user_emails"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "user_emails_delete_own" ON "user_emails" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("user_emails"."user_id" = (select auth.uid()));