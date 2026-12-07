-- Last sign-in time per account, for the Teachers and Staff and roles pages.
-- auth.users is not readable from the browser, so staff read it through this
-- function. Only admins (director, registrar, academic dean) get rows.

CREATE OR REPLACE FUNCTION public.last_sign_ins()
RETURNS TABLE (user_id UUID, last_sign_in_at TIMESTAMPTZ)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT u.id, u.last_sign_in_at
  FROM auth.users u
  WHERE public.is_admin();
$$;

REVOKE ALL ON FUNCTION public.last_sign_ins() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.last_sign_ins() TO authenticated;
