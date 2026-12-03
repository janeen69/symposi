-- An open verification challenge belongs to one address. When that address is edited or
-- removed, void the challenge so a stale code can never verify it later (for example if
-- the user edits A to B and back to A). Definer: clients cannot touch the challenge table.
CREATE FUNCTION private.void_email_challenges() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.email IS NOT DISTINCT FROM OLD.email THEN
    RETURN NULL;
  END IF;
  UPDATE public.email_verification_challenges
     SET voided_at = now()
   WHERE user_id = OLD.user_id
     AND email = OLD.email
     AND voided_at IS NULL
     AND consumed_at IS NULL;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER user_emails_void_challenges AFTER UPDATE OF email OR DELETE ON public.user_emails
  FOR EACH ROW EXECUTE FUNCTION private.void_email_challenges();
