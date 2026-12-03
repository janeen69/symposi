-- For end users (auth.uid() is not null): record who wrote the row, ignoring anything the
-- client supplied, and refuse to move a row to another event or organisation. Contexts with no
-- end user (migrations, privileged server code) are exempt, as for events and event_labels.
-- A faq_entries row may still change group_id: the composite foreign key keeps it in the event.
CREATE FUNCTION private.guard_event_content() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;
  NEW.updated_by := (SELECT auth.uid());
  IF TG_OP = 'UPDATE' AND (
       NEW.event_id IS DISTINCT FROM OLD.event_id
    OR NEW.organisation_id IS DISTINCT FROM OLD.organisation_id
  ) THEN
    RAISE EXCEPTION 'content cannot move to another event or organisation' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER faq_groups_guard BEFORE INSERT OR UPDATE ON public.faq_groups
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_content();
--> statement-breakpoint
CREATE TRIGGER faq_groups_set_updated_at BEFORE UPDATE ON public.faq_groups
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER faq_entries_guard BEFORE INSERT OR UPDATE ON public.faq_entries
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_content();
--> statement-breakpoint
CREATE TRIGGER faq_entries_set_updated_at BEFORE UPDATE ON public.faq_entries
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER venues_guard BEFORE INSERT OR UPDATE ON public.venues
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_content();
--> statement-breakpoint
CREATE TRIGGER venues_set_updated_at BEFORE UPDATE ON public.venues
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER info_pages_guard BEFORE INSERT OR UPDATE ON public.info_pages
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_content();
--> statement-breakpoint
CREATE TRIGGER info_pages_set_updated_at BEFORE UPDATE ON public.info_pages
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
