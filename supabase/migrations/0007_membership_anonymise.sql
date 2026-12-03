-- When an auth user is deleted, the FK sets event_memberships.user_id to NULL. Keep the
-- row (event history) but make it anonymous: drop the email and stamp anonymised_at, so
-- nothing on it identifies the person and the identity check still holds.
CREATE FUNCTION private.anonymise_membership() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.user_id IS NOT NULL AND NEW.user_id IS NULL AND NEW.anonymised_at IS NULL THEN
    NEW.anonymised_at := now();
    NEW.email := NULL;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER event_memberships_anonymise BEFORE UPDATE OF user_id ON public.event_memberships
  FOR EACH ROW EXECUTE FUNCTION private.anonymise_membership();
