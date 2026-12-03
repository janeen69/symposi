-- Schema for RLS helper functions. It is NOT in the API's exposed schemas
-- (supabase/config.jsonc api.schemas), so these functions cannot be called as RPC.
CREATE SCHEMA IF NOT EXISTS private;
--> statement-breakpoint
REVOKE ALL ON SCHEMA private FROM PUBLIC;
--> statement-breakpoint
-- Policies run as the calling role, which therefore needs USAGE to resolve helpers.
GRANT USAGE ON SCHEMA private TO authenticated;
--> statement-breakpoint
-- New functions in private are not executable by default; each helper grants EXECUTE explicitly.
ALTER DEFAULT PRIVILEGES IN SCHEMA private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
