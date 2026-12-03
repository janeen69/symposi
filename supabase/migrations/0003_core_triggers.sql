CREATE TRIGGER organisations_set_updated_at BEFORE UPDATE ON public.organisations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER events_set_updated_at BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER event_memberships_set_updated_at BEFORE UPDATE ON public.event_memberships
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint

-- Column-level rules RLS WITH CHECK cannot express. Organisers (editors) may edit event
-- details and branding, but only an owner may change status, and nobody may move an
-- event to another organisation or change its id. Server contexts with no end-user
-- identity (auth.uid() is null: migrations and privileged server code) are exempt.
CREATE FUNCTION private.guard_event_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.organisation_id IS DISTINCT FROM OLD.organisation_id THEN
    RAISE EXCEPTION 'events.id and events.organisation_id are immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT private.is_organiser(OLD.id, 'organiser_owner') THEN
    RAISE EXCEPTION 'only an organiser owner may change event status' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER events_guard_update BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_update();
