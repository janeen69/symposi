-- Caller may read p_other's PUBLIC profile when they share a visible event:
--   * the caller is an attendee/speaker of a published or live event, or an organiser
--     (AAL2) of the event, AND
--   * p_other holds any membership in that same event.
-- Membership changes apply immediately because this reads current rows on every query.
CREATE FUNCTION private.shares_visible_event(p_other uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.event_memberships mine
    JOIN public.event_memberships theirs
      ON theirs.event_id = mine.event_id AND theirs.user_id = p_other
    JOIN public.events e ON e.id = mine.event_id
    WHERE mine.user_id = (SELECT auth.uid())
      AND (
        (mine.roles && ARRAY['attendee', 'speaker'] AND e.status IN ('published', 'live'))
        OR (mine.roles && ARRAY['organiser_owner', 'organiser_editor', 'organiser_viewer']
            AND coalesce((SELECT auth.jwt()) ->> 'aal', '') = 'aal2')
      )
  );
END $$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.shares_visible_event(uuid) TO authenticated;
