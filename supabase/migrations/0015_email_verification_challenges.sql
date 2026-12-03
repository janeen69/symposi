CREATE TABLE "email_verification_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"voided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_verification_challenges_attempts_check" CHECK ("email_verification_challenges"."attempts" >= 0 and "email_verification_challenges"."attempts" <= 5),
	CONSTRAINT "email_verification_challenges_email_lower_check" CHECK ("email_verification_challenges"."email" = lower("email_verification_challenges"."email"))
);
--> statement-breakpoint
ALTER TABLE "email_verification_challenges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "email_verification_challenges" ADD CONSTRAINT "email_verification_challenges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_verification_challenges_user_created_idx" ON "email_verification_challenges" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "email_verification_challenges_user_email_created_idx" ON "email_verification_challenges" USING btree ("user_id","email","created_at");--> statement-breakpoint
CREATE POLICY "email_verification_challenges_deny_clients" ON "email_verification_challenges" AS PERMISSIVE FOR ALL TO "authenticated" USING (false) WITH CHECK (false);