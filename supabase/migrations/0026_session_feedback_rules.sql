-- Rules for session_feedback that Drizzle cannot express: server-set timestamps, immutable keys, the
-- summary view and the function that renews a session's code.

-- created_at is the server's time of first receipt and cannot be chosen by a client; updated_at is the time
-- of the latest change; the keys cannot move. Contexts with no end user (auth.uid() is null: imports,
-- maintenance) are exempt, as in guard_event_content. submitted_at is the device's clock and is kept as sent.
CREATE FUNCTION private.guard_session_feedback() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.session_id IS DISTINCT FROM OLD.session_id
     OR NEW.event_id IS DISTINCT FROM OLD.event_id
     OR NEW.organisation_id IS DISTINCT FROM OLD.organisation_id THEN
    RAISE EXCEPTION 'feedback cannot move to another person, session or event' USING ERRCODE = '42501';
  END IF;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER session_feedback_guard BEFORE INSERT OR UPDATE ON public.session_feedback
  FOR EACH ROW EXECUTE FUNCTION private.guard_session_feedback();
--> statement-breakpoint
-- The number of feedback rows and the average rating of each session. security_invoker makes it run as the
-- caller, so session_feedback's policies decide what is counted: organisers see their event, an attendee only
-- their own row.
CREATE VIEW public.session_feedback_summary WITH (security_invoker = true) AS
  SELECT event_id, session_id, count(*)::integer AS feedback_count, round(avg(rating)::numeric, 2) AS average_rating
  FROM public.session_feedback
  GROUP BY event_id, session_id;
--> statement-breakpoint
REVOKE ALL ON public.session_feedback_summary FROM PUBLIC, anon;
--> statement-breakpoint
GRANT SELECT ON public.session_feedback_summary TO authenticated;
--> statement-breakpoint
-- Replaces a session's feedback code with a newly generated one. SECURITY INVOKER: the update runs under the
-- caller's RLS; the explicit editor check stops a caller who may not write from getting a code back.
CREATE FUNCTION public.regenerate_feedback_code(p_session_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_event uuid;
  v_code text;
BEGIN
  SELECT event_id INTO v_event FROM public.sessions WHERE id = p_session_id;
  IF v_event IS NULL OR NOT private.is_organiser(v_event, 'organiser_editor') THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.sessions SET feedback_code = private.new_feedback_code() WHERE id = p_session_id
    RETURNING feedback_code INTO v_code;
  RETURN v_code;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.regenerate_feedback_code(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.regenerate_feedback_code(uuid) TO authenticated;
