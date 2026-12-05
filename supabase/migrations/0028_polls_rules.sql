-- Rules for polls that Drizzle cannot express: the session link, the triggers, the voting function and the
-- totals function. See openspec/changes/add-event-polls/design.md.

-- A poll may belong to a session of the same event. ON DELETE SET NULL (column) clears only the link, so deleting a
-- session never touches event_id (NOT NULL, part of the key). With session_id null the key is not checked.
ALTER TABLE public.polls ADD CONSTRAINT polls_session_fk
  FOREIGN KEY (event_id, session_id) REFERENCES public.sessions (event_id, id) ON DELETE SET NULL (session_id);
--> statement-breakpoint

-- The same guard as the content tables: record the writer, refuse to move a row to another event.
CREATE TRIGGER polls_guard BEFORE INSERT OR UPDATE ON public.polls
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_content();
--> statement-breakpoint
CREATE TRIGGER polls_set_updated_at BEFORE UPDATE ON public.polls
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER poll_options_guard BEFORE INSERT OR UPDATE ON public.poll_options
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_content();
--> statement-breakpoint
CREATE TRIGGER poll_options_set_updated_at BEFORE UPDATE ON public.poll_options
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint

-- published_at is the time of the first publish: set once by this trigger, never by a client, and it freezes the
-- poll's answers (see guard_poll_option). A poll in any state other than draft needs at least two answers. Any state
-- may move to any other (an ended poll can be reopened, an archived one published again), so there is no transition table.
CREATE FUNCTION private.guard_poll() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.published_at := CASE WHEN NEW.status = 'published' THEN now() END;
  ELSE
    NEW.published_at := COALESCE(OLD.published_at, CASE WHEN NEW.status = 'published' THEN now() END);
  END IF;
  IF NEW.status <> 'draft'
     AND (SELECT count(*) FROM public.poll_options o WHERE o.poll_id = NEW.id) < 2 THEN
    RAISE EXCEPTION 'a poll needs at least two answers before it leaves draft' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER polls_rules BEFORE INSERT OR UPDATE ON public.polls
  FOR EACH ROW EXECUTE FUNCTION private.guard_poll();
--> statement-breakpoint

-- The set of answers (add, remove, order) is fixed once the poll has been published, whatever state it is in
-- now, so moving a poll back to draft cannot let the answers change under existing votes. The wording may be
-- corrected. An answer never moves to another poll. At most 20 answers. A delete that comes from a cascade (the
-- poll or the event is being deleted) runs one trigger level down and is allowed.
CREATE FUNCTION private.guard_poll_option() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_poll uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.poll_id ELSE NEW.poll_id END;
  v_published timestamptz;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.poll_id IS DISTINCT FROM OLD.poll_id THEN
    RAISE EXCEPTION 'an answer cannot move to another poll' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;
  SELECT p.published_at INTO v_published FROM public.polls p WHERE p.id = v_poll;
  IF v_published IS NOT NULL AND (
       TG_OP IN ('INSERT', 'DELETE')
       OR (TG_OP = 'UPDATE' AND NEW.sort_order IS DISTINCT FROM OLD.sort_order)
     ) THEN
    RAISE EXCEPTION 'the answers of a poll that has been published cannot be added, removed or reordered' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT'
     AND (SELECT count(*) FROM public.poll_options o WHERE o.poll_id = NEW.poll_id) >= 20 THEN
    RAISE EXCEPTION 'a poll has at most 20 answers' USING ERRCODE = '23514';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
--> statement-breakpoint
CREATE TRIGGER poll_options_rules BEFORE INSERT OR UPDATE OR DELETE ON public.poll_options
  FOR EACH ROW EXECUTE FUNCTION private.guard_poll_option();
--> statement-breakpoint

-- created_at and updated_at are the server's times and cannot be chosen by a client; the keys cannot move.
-- Contexts with no end user (auth.uid() is null: imports, maintenance) are exempt, as in guard_event_content.
CREATE FUNCTION private.guard_poll_vote() RETURNS trigger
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
     OR NEW.poll_id IS DISTINCT FROM OLD.poll_id
     OR NEW.event_id IS DISTINCT FROM OLD.event_id
     OR NEW.organisation_id IS DISTINCT FROM OLD.organisation_id THEN
    RAISE EXCEPTION 'a vote cannot move to another person, poll or event' USING ERRCODE = '42501';
  END IF;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER poll_votes_guard BEFORE INSERT OR UPDATE ON public.poll_votes
  FOR EACH ROW EXECUTE FUNCTION private.guard_poll_vote();
--> statement-breakpoint

-- Casts or changes the caller's vote. SECURITY INVOKER: the policies on poll_votes still apply as a second line.
-- The function exists so a refusal says why (not found, not open, closed, bad answer, already voted); the plain
-- policies would all answer 42501. Repeating the same answer succeeds and changes nothing.
CREATE FUNCTION public.cast_poll_vote(p_poll uuid, p_option uuid) RETURNS public.poll_votes
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_poll public.polls;
  v_vote public.poll_votes;
BEGIN
  SELECT * INTO v_poll FROM public.polls WHERE id = p_poll;
  -- Not visible to the caller (a draft, an archived poll, another event) is the same as not there.
  IF NOT FOUND OR v_poll.status IN ('draft', 'archived') OR NOT private.is_event_member(v_poll.event_id) THEN
    RAISE EXCEPTION 'poll_not_found' USING ERRCODE = 'P0001';
  END IF;
  IF v_poll.status = 'ended' OR (v_poll.end_at IS NOT NULL AND v_poll.end_at <= now()) THEN
    RAISE EXCEPTION 'poll_closed' USING ERRCODE = 'P0001';
  END IF;
  IF COALESCE(v_poll.start_at, v_poll.published_at) > now() THEN
    RAISE EXCEPTION 'poll_not_open' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.poll_options o WHERE o.id = p_option AND o.poll_id = p_poll) THEN
    RAISE EXCEPTION 'poll_bad_option' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.poll_votes (organisation_id, event_id, user_id, poll_id, option_id)
    VALUES (v_poll.organisation_id, v_poll.event_id, (SELECT auth.uid()), p_poll, p_option)
    ON CONFLICT (user_id, poll_id) DO NOTHING
    RETURNING * INTO v_vote;
  IF FOUND THEN
    RETURN v_vote;
  END IF;

  SELECT * INTO v_vote FROM public.poll_votes WHERE user_id = (SELECT auth.uid()) AND poll_id = p_poll;
  IF v_vote.option_id = p_option THEN
    RETURN v_vote;
  END IF;
  IF NOT v_poll.allow_vote_change THEN
    RAISE EXCEPTION 'poll_already_voted' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.poll_votes SET option_id = p_option
    WHERE user_id = (SELECT auth.uid()) AND poll_id = p_poll
    RETURNING * INTO v_vote;
  RETURN v_vote;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.cast_poll_vote(uuid, uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.cast_poll_vote(uuid, uuid) TO authenticated;
--> statement-breakpoint

-- The votes per answer of a poll, in the organiser's order, counts only. SECURITY DEFINER because attendees cannot
-- read other people's votes; the checks below take the place of RLS. Organisers (AAL2) always get the totals. A
-- member gets them only for a published or ended poll and only as the poll's rule allows. Everything else raises:
-- poll_not_found (drafts, archived polls, outsiders) or poll_results_hidden.
CREATE FUNCTION public.poll_results(p_poll uuid) RETURNS TABLE (option_id uuid, votes bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_poll public.polls;
  v_closed boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'poll_not_found' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_poll FROM public.polls p WHERE p.id = p_poll;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'poll_not_found' USING ERRCODE = 'P0001';
  END IF;
  IF NOT private.is_organiser(v_poll.event_id) THEN
    IF NOT private.is_event_member(v_poll.event_id) OR v_poll.status NOT IN ('published', 'ended') THEN
      RAISE EXCEPTION 'poll_not_found' USING ERRCODE = 'P0001';
    END IF;
    v_closed := v_poll.status = 'ended' OR (v_poll.end_at IS NOT NULL AND v_poll.end_at <= now());
    IF NOT (
      v_poll.results_visibility = 'always'
      OR (v_poll.results_visibility = 'after_close' AND v_closed)
      OR (v_poll.results_visibility = 'after_vote'
          AND EXISTS (SELECT 1 FROM public.poll_votes pv WHERE pv.poll_id = p_poll AND pv.user_id = v_uid))
    ) THEN
      RAISE EXCEPTION 'poll_results_hidden' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN QUERY
    SELECT o.id, count(pv.user_id)
    FROM public.poll_options o
    LEFT JOIN public.poll_votes pv ON pv.poll_id = o.poll_id AND pv.option_id = o.id
    WHERE o.poll_id = p_poll
    GROUP BY o.id, o.sort_order
    ORDER BY o.sort_order, o.id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.poll_results(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.poll_results(uuid) TO authenticated;
