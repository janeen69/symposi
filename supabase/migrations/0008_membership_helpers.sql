-- May the caller create, change or remove a membership with these roles in this event?
--   * organiser roles (owner/editor/viewer) in the row  -> caller must be organiser_owner
--   * attendee/speaker only                              -> caller must be organiser_editor or above
--   * never a membership of the caller's own (nobody changes their own roles)
-- Organiser checks already require AAL2. Called from policies for the old row (USING)
-- and the new row (WITH CHECK), so an editor cannot grant or revoke organiser roles.
CREATE FUNCTION private.can_manage_membership(p_event uuid, p_roles text[], p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT p_user IS DISTINCT FROM (SELECT auth.uid())
     AND private.is_organiser(
           p_event,
           CASE WHEN p_roles && ARRAY['organiser_owner', 'organiser_editor', 'organiser_viewer']
                THEN 'organiser_owner' ELSE 'organiser_editor' END)
$$;
--> statement-breakpoint

-- Caller is an editor or owner (AAL2) of at least one event of the organisation.
-- Used for organisation-level lists such as attendee types.
CREATE FUNCTION private.is_org_organiser(p_org uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF coalesce((SELECT auth.jwt()) ->> 'aal', '') <> 'aal2' THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.event_memberships m
    WHERE m.organisation_id = p_org
      AND m.user_id = (SELECT auth.uid())
      AND m.roles && ARRAY['organiser_owner', 'organiser_editor']
  );
END $$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION
  private.can_manage_membership(uuid, text[], uuid),
  private.is_org_organiser(uuid)
TO authenticated;
