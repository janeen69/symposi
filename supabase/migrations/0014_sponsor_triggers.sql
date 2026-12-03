CREATE TRIGGER sponsors_set_updated_at BEFORE UPDATE ON public.sponsors
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
