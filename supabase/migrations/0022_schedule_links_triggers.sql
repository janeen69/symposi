-- Links between schedule rows. ON DELETE SET NULL (column) clears only the named column, so deleting
-- a track, room, session type or venue never touches event_id (which is NOT NULL and part of the key).
-- Needs PostgreSQL 15 or later. Drizzle cannot express the column list, so these are written here.
-- With the link column null the key is not checked (MATCH SIMPLE), so an unset room, track or type is fine.
ALTER TABLE public.rooms ADD CONSTRAINT rooms_venue_fk
  FOREIGN KEY (event_id, venue_id) REFERENCES public.venues (event_id, id) ON DELETE SET NULL (venue_id);
--> statement-breakpoint
ALTER TABLE public.sessions ADD CONSTRAINT sessions_room_fk
  FOREIGN KEY (event_id, room_id) REFERENCES public.rooms (event_id, id) ON DELETE SET NULL (room_id);
--> statement-breakpoint
ALTER TABLE public.sessions ADD CONSTRAINT sessions_track_fk
  FOREIGN KEY (event_id, track_id) REFERENCES public.tracks (event_id, id) ON DELETE SET NULL (track_id);
--> statement-breakpoint
ALTER TABLE public.sessions ADD CONSTRAINT sessions_session_type_fk
  FOREIGN KEY (event_id, session_type_id) REFERENCES public.session_types (event_id, id) ON DELETE SET NULL (session_type_id);
--> statement-breakpoint
-- The same guard as the content tables: record the writer, and refuse to move a row to another event.
CREATE TRIGGER tracks_guard BEFORE INSERT OR UPDATE ON public.tracks
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_content();
--> statement-breakpoint
CREATE TRIGGER tracks_set_updated_at BEFORE UPDATE ON public.tracks
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER rooms_guard BEFORE INSERT OR UPDATE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_content();
--> statement-breakpoint
CREATE TRIGGER rooms_set_updated_at BEFORE UPDATE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER session_types_guard BEFORE INSERT OR UPDATE ON public.session_types
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_content();
--> statement-breakpoint
CREATE TRIGGER session_types_set_updated_at BEFORE UPDATE ON public.session_types
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER speakers_guard BEFORE INSERT OR UPDATE ON public.speakers
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_content();
--> statement-breakpoint
CREATE TRIGGER speakers_set_updated_at BEFORE UPDATE ON public.speakers
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER sessions_guard BEFORE INSERT OR UPDATE ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_content();
--> statement-breakpoint
CREATE TRIGGER sessions_set_updated_at BEFORE UPDATE ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
-- session_speakers has no updated_at: only the guard.
CREATE TRIGGER session_speakers_guard BEFORE INSERT OR UPDATE ON public.session_speakers
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_content();
--> statement-breakpoint
-- Replaces a session's speakers (in the given order) in one transaction. SECURITY INVOKER: every
-- statement runs under the caller's RLS, so a caller who cannot write, or who names a speaker of
-- another event (the composite foreign key refuses it), changes nothing. An explicit editor check
-- stops a caller who may not write from "succeeding" with an empty list, which RLS alone would allow.
CREATE FUNCTION public.set_session_speakers(p_session_id uuid, p_speaker_ids uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_event uuid;
  v_org uuid;
  v_count integer;
BEGIN
  SELECT event_id, organisation_id INTO v_event, v_org FROM public.sessions WHERE id = p_session_id;
  IF v_event IS NULL OR NOT private.is_organiser(v_event, 'organiser_editor') THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.session_speakers WHERE session_id = p_session_id;
  INSERT INTO public.session_speakers (organisation_id, event_id, session_id, speaker_id, sort_order)
    SELECT v_org, v_event, p_session_id, s.speaker_id, (s.position - 1)::integer
    FROM unnest(coalesce(p_speaker_ids, '{}'::uuid[])) WITH ORDINALITY AS s(speaker_id, position);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;
--> statement-breakpoint
-- Supabase grants new functions to anon and public by default; this one is for signed-in callers only.
REVOKE ALL ON FUNCTION public.set_session_speakers(uuid, uuid[]) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.set_session_speakers(uuid, uuid[]) TO authenticated;
