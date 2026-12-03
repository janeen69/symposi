CREATE TRIGGER profiles_set_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER profile_private_set_updated_at BEFORE UPDATE ON public.profile_private
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint

-- Lower-cases and trims addresses so uniqueness holds in any letter case, and resets
-- verification when the address of an existing row is edited. Clients can never move
-- verified_at themselves; privileged server contexts (auth.uid() is null) can.
CREATE FUNCTION private.guard_user_email() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.email := lower(btrim(NEW.email));
  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'user_emails.user_id is immutable' USING ERRCODE = '42501';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      NEW.verified_at := NULL;
    ELSIF NEW.verified_at IS DISTINCT FROM OLD.verified_at AND (SELECT auth.uid()) IS NOT NULL THEN
      RAISE EXCEPTION 'verified_at can only be set by the platform' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER user_emails_guard BEFORE INSERT OR UPDATE ON public.user_emails
  FOR EACH ROW EXECUTE FUNCTION private.guard_user_email();
--> statement-breakpoint

-- First sign-in: create the profile rows and the primary email row. The primary email is
-- verified from the start when the auth provider has already confirmed it (e.g. Google).
CREATE FUNCTION private.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (user_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  INSERT INTO public.profile_private (user_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  IF NEW.email IS NOT NULL THEN
    INSERT INTO public.user_emails (user_id, email, verified_at)
    VALUES (NEW.id, NEW.email, NEW.email_confirmed_at)
    ON CONFLICT (email) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.handle_new_user();
--> statement-breakpoint

-- Email one-time-code sign-in creates the user unconfirmed and confirms on first use:
-- mark the matching primary email verified at that moment.
CREATE FUNCTION private.handle_user_confirmed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.user_emails
     SET verified_at = NEW.email_confirmed_at
   WHERE user_id = NEW.id
     AND email = lower(btrim(NEW.email))
     AND verified_at IS NULL;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER on_auth_user_confirmed AFTER UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW WHEN (OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL)
  EXECUTE FUNCTION private.handle_user_confirmed();
