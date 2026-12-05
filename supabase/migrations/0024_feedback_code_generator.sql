-- The session feedback code: five characters from an alphabet without look-alikes (no I, L, O, 0, 1).
-- It is the default of sessions.feedback_code, so it must exist before the migration that adds the column.
-- The bytes come from gen_random_uuid() (core PostgreSQL, no extension). The code is readable by whoever can
-- read the session by design, so this is about variety, not secrecy. Keep the alphabet and length in step with
-- FEEDBACK_CODE_ALPHABET and FEEDBACK_CODE_LENGTH in packages/domain (a unit test checks it).
CREATE FUNCTION private.new_feedback_code() RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = '' AS $$
DECLARE
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea := uuid_send(gen_random_uuid());
  v_code text := '';
  i integer;
BEGIN
  FOR i IN 0..4 LOOP
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % length(v_alphabet)) + 1, 1);
  END LOOP;
  RETURN v_code;
END $$;
--> statement-breakpoint
-- The first five bytes of a version 4 UUID are all random (only bytes 6 and 8 carry the version and variant).
REVOKE ALL ON FUNCTION private.new_feedback_code() FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.new_feedback_code() TO authenticated;
