-- Links email-only (pre-account) memberships to an account. Only VERIFIED addresses of
-- the account count, so an unverified address can never claim someone else's records.
-- Privileged: not granted to any API role, and the user id comes from the caller (a
-- trigger or a server-side process), never from a client.
--   * no membership yet in that event -> the row is linked (user_id set, email cleared)
--   * already a member of that event  -> roles are unioned into the existing row and the
--                                        unlinked row is deleted
-- Returns the number of unlinked rows consumed.
CREATE FUNCTION private.link_memberships_for_verified_email(p_user uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_row record;
  v_existing uuid;
  v_count integer := 0;
BEGIN
  FOR v_row IN
    SELECT m.id, m.event_id, m.roles, m.attendee_type_id
    FROM public.event_memberships m
    WHERE m.user_id IS NULL
      AND m.anonymised_at IS NULL
      AND lower(m.email) IN (
        SELECT ue.email FROM public.user_emails ue
        WHERE ue.user_id = p_user AND ue.verified_at IS NOT NULL
      )
    ORDER BY m.id
    FOR UPDATE
  LOOP
    SELECT e.id INTO v_existing
    FROM public.event_memberships e
    WHERE e.event_id = v_row.event_id AND e.user_id = p_user;

    IF v_existing IS NULL THEN
      UPDATE public.event_memberships SET user_id = p_user, email = NULL WHERE id = v_row.id;
    ELSE
      -- Merge first, then delete, so an unlinked owner row never leaves the event ownerless.
      UPDATE public.event_memberships e
         SET roles = (SELECT array_agg(DISTINCT r ORDER BY r) FROM unnest(e.roles || v_row.roles) AS r),
             attendee_type_id = coalesce(e.attendee_type_id, v_row.attendee_type_id)
       WHERE e.id = v_existing;
      DELETE FROM public.event_memberships WHERE id = v_row.id;
    END IF;
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.link_memberships_for_verified_email(uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

CREATE FUNCTION private.link_on_email_verified() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.link_memberships_for_verified_email(NEW.user_id);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER user_emails_link_memberships AFTER INSERT OR UPDATE OF verified_at ON public.user_emails
  FOR EACH ROW WHEN (NEW.verified_at IS NOT NULL)
  EXECUTE FUNCTION private.link_on_email_verified();
