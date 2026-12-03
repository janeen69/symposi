-- For end users (auth.uid() is not null): record who wrote the row, ignoring anything the
-- client supplied, and refuse to move an override to another key, event or organisation.
-- Contexts with no end user (migrations, privileged server code) are exempt, as for events.
CREATE FUNCTION private.guard_event_label() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;
  NEW.updated_by := (SELECT auth.uid());
  IF TG_OP = 'UPDATE' AND (
       NEW.key IS DISTINCT FROM OLD.key
    OR NEW.event_id IS DISTINCT FROM OLD.event_id
    OR NEW.organisation_id IS DISTINCT FROM OLD.organisation_id
  ) THEN
    RAISE EXCEPTION 'an event label cannot change key, event or organisation' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER event_labels_guard BEFORE INSERT OR UPDATE ON public.event_labels
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_label();
--> statement-breakpoint
CREATE TRIGGER event_labels_set_updated_at BEFORE UPDATE ON public.event_labels
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
