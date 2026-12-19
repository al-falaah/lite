-- Handwritten signatures on certificates (owner, 2026-12-20). The director and each teacher sign once,
-- with a finger, a stylus or a mouse; the signature is printed above their name on every certificate.
-- Stored as a small transparent PNG (data URL). Read and written only through the functions below.

CREATE TABLE IF NOT EXISTS public.signatures (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  image TEXT NOT NULL CHECK (image LIKE 'data:image/png;base64,%' AND length(image) < 400000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.signatures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.signatures FROM PUBLIC, anon, authenticated;

-- Teachers and staff (is_admin) may sign.
CREATE OR REPLACE FUNCTION public._may_sign()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.is_admin(), false) OR public._my_teacher_id() IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public._may_sign() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.my_signature()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT image FROM signatures WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.save_my_signature(p_image TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT _may_sign() THEN RAISE EXCEPTION 'Only teachers and staff can sign certificates'; END IF;
  IF p_image IS NULL THEN
    DELETE FROM signatures WHERE user_id = auth.uid();
    RETURN;
  END IF;
  IF p_image NOT LIKE 'data:image/png;base64,%' OR length(p_image) >= 400000 THEN RAISE EXCEPTION 'The signature image is not valid'; END IF;
  INSERT INTO signatures (user_id, image, updated_at) VALUES (auth.uid(), p_image, now())
  ON CONFLICT (user_id) DO UPDATE SET image = EXCLUDED.image, updated_at = now();
END;
$$;

-- Signatures for one certificate: the director's, and the teacher's (the student's teacher for the program,
-- else the teacher named on the certificate). For the certificate's student, their teacher, and staff.
CREATE OR REPLACE FUNCTION public.certificate_signatures(p_certificate UUID)
RETURNS TABLE (director TEXT, teacher TEXT) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c certificates%ROWTYPE;
  v_sid UUID;
  v_teacher UUID;
BEGIN
  SELECT * INTO c FROM certificates WHERE id = p_certificate;
  IF NOT FOUND THEN RETURN; END IF;
  -- certificates.student_id is the sign-in id; find the students row.
  SELECT s.id INTO v_sid FROM students s LEFT JOIN auth.users u ON u.id = c.student_id
  WHERE s.auth_user_id = c.student_id OR lower(s.email) = lower(u.email) LIMIT 1;
  SELECT a.teacher_id INTO v_teacher FROM teacher_student_assignments a
  WHERE a.student_id = v_sid AND a.program = c.program_id
  ORDER BY (a.status = 'assigned') DESC, a.assigned_at DESC NULLS LAST LIMIT 1;
  IF v_teacher IS NULL AND c.teacher_name IS NOT NULL THEN
    SELECT t.id INTO v_teacher FROM teachers t WHERE lower(t.full_name) = lower(c.teacher_name) LIMIT 1;
  END IF;

  IF NOT COALESCE(c.student_id = auth.uid() OR public.is_admin()
          OR (v_teacher IS NOT NULL AND v_teacher = public._my_teacher_id()), false) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  RETURN QUERY SELECT
    (SELECT sg.image FROM signatures sg JOIN profiles p ON p.id = sg.user_id WHERE p.role = 'director' ORDER BY sg.updated_at DESC LIMIT 1),
    (SELECT sg.image FROM signatures sg JOIN teachers t ON sg.user_id = COALESCE(t.auth_user_id,
        (SELECT u.id FROM auth.users u WHERE lower(u.email) = lower(t.email) LIMIT 1))
     WHERE t.id = v_teacher LIMIT 1);
END;
$$;

REVOKE ALL ON FUNCTION public.my_signature() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_my_signature(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.certificate_signatures(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_signature() TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_my_signature(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.certificate_signatures(UUID) TO authenticated;
