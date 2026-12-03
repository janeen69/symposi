-- Caller is a team lead, marketing lead or booth staff of the sponsor. Definer so the
-- sponsor_memberships select policy can use it without recursing into its own RLS.
CREATE FUNCTION private.is_sponsor_member(p_sponsor uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.sponsor_memberships s
    WHERE s.sponsor_id = p_sponsor AND s.user_id = (SELECT auth.uid())
  );
END $$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.is_sponsor_member(uuid) TO authenticated;
