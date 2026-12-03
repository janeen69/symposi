-- A published or live event must always keep at least one linked organiser_owner.
-- Fires when an owner membership is deleted or loses the owner role. Anonymising a
-- deleted account (roles unchanged) is deliberately not checked so account deletion is
-- never blocked, and an event being deleted (parent row already gone) is allowed.
-- To hand over ownership, add the new owner first, then remove the old one.
CREATE FUNCTION private.ensure_event_has_owner() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT (OLD.roles @> ARRAY['organiser_owner']) THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.roles @> ARRAY['organiser_owner'] THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM public.events e WHERE e.id = OLD.event_id AND e.status IN ('published', 'live'))
     AND NOT EXISTS (
       SELECT 1 FROM public.event_memberships m
       WHERE m.event_id = OLD.event_id
         AND m.id <> OLD.id
         AND m.user_id IS NOT NULL
         AND m.roles @> ARRAY['organiser_owner']
     ) THEN
    RAISE EXCEPTION 'a published or live event must keep at least one organiser owner'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER event_memberships_keep_owner AFTER UPDATE OF roles OR DELETE ON public.event_memberships
  FOR EACH ROW EXECUTE FUNCTION private.ensure_event_has_owner();
--> statement-breakpoint

-- Every new organisation starts with the default attendee types; organisers manage the
-- list afterwards. Runs as definer because organisations are created by privileged code.
CREATE FUNCTION private.seed_attendee_types() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.attendee_types (organisation_id, name, sort_order)
  SELECT NEW.id, t.name, t.ord
  FROM unnest(ARRAY['Delegate', 'VIP', 'Speaker', 'Exhibitor', 'Press', 'Staff'])
       WITH ORDINALITY AS t(name, ord);
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER organisations_seed_attendee_types AFTER INSERT ON public.organisations
  FOR EACH ROW EXECUTE FUNCTION private.seed_attendee_types();
