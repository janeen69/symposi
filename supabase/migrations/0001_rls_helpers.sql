-- RLS helper functions. They live in the unexposed `private` schema, run as SECURITY
-- DEFINER (so policies on one table can read memberships without recursing through
-- that table's own RLS), pin search_path, and take identity only from the JWT.
-- plpgsql is used so the bodies are not validated until run: the tables they read
-- are created in the next migration.

CREATE FUNCTION private.set_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint

-- Used by a CHECK constraint, so it runs as the writing role: invoker, not definer.
CREATE FUNCTION private.is_valid_timezone(p_tz text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_tz)
$$;
--> statement-breakpoint

-- True when the caller holds ANY of p_roles in p_event. Does not look at AAL.
CREATE FUNCTION private.has_event_role(p_event uuid, p_roles text[]) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.event_memberships m
    WHERE m.event_id = p_event
      AND m.user_id = (SELECT auth.uid())
      AND m.roles && p_roles
  );
END $$;
--> statement-breakpoint

-- Caller is an attendee or speaker of the event (sponsor staff are attendees too).
-- Organiser-only memberships do NOT count.
CREATE FUNCTION private.is_event_member(p_event uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.has_event_role(p_event, ARRAY['attendee', 'speaker'])
$$;
--> statement-breakpoint

-- Caller holds at least p_min organiser role in the event AND the session is AAL2.
-- p_min: organiser_viewer | organiser_editor | organiser_owner (anything else raises).
CREATE FUNCTION private.is_organiser(p_event uuid, p_min text DEFAULT 'organiser_viewer') RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_roles text[];
BEGIN
  v_roles := CASE p_min
    WHEN 'organiser_viewer' THEN ARRAY['organiser_owner', 'organiser_editor', 'organiser_viewer']
    WHEN 'organiser_editor' THEN ARRAY['organiser_owner', 'organiser_editor']
    WHEN 'organiser_owner'  THEN ARRAY['organiser_owner']
    ELSE NULL
  END;
  IF v_roles IS NULL THEN
    RAISE EXCEPTION 'unknown organiser role %', p_min;
  END IF;
  IF coalesce((SELECT auth.jwt()) ->> 'aal', '') <> 'aal2' THEN
    RETURN false;
  END IF;
  RETURN private.has_event_role(p_event, v_roles);
END $$;
--> statement-breakpoint

-- Caller belongs to the organisation: attendee/speaker of any of its events, or an
-- organiser (AAL2) of any of its events.
CREATE FUNCTION private.is_org_member(p_org uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.event_memberships m
    WHERE m.organisation_id = p_org
      AND m.user_id = (SELECT auth.uid())
      AND (
        m.roles && ARRAY['attendee', 'speaker']
        OR (m.roles && ARRAY['organiser_owner', 'organiser_editor', 'organiser_viewer']
            AND coalesce((SELECT auth.jwt()) ->> 'aal', '') = 'aal2')
      )
  );
END $$;
--> statement-breakpoint

GRANT EXECUTE ON FUNCTION
  private.set_updated_at(),
  private.is_valid_timezone(text),
  private.has_event_role(uuid, text[]),
  private.is_event_member(uuid),
  private.is_organiser(uuid, text),
  private.is_org_member(uuid)
TO authenticated;
