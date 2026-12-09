-- A current student asks for another program. It becomes an application
-- (student_id set) that the registrar approves or rejects like any other;
-- payment is accepted only once it is approved (create-stripe-checkout).

ALTER TABLE public.applications ADD COLUMN IF NOT EXISTS student_id UUID REFERENCES public.students(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS applications_student_id_idx ON public.applications (student_id);

CREATE OR REPLACE FUNCTION public.request_program(
  p_program TEXT,
  p_can_read_quran BOOLEAN,
  p_tajweed_level TEXT,
  p_has_studied_arabic BOOLEAN,
  p_arabic_level TEXT,
  p_motivation TEXT
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  s students%ROWTYPE;
  v_id UUID;
BEGIN
  SELECT * INTO s FROM students WHERE auth_user_id = auth.uid() LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only students can request a program' USING ERRCODE = '42501';
  END IF;
  IF p_program IS NULL OR btrim(p_program) = '' THEN
    RAISE EXCEPTION 'Choose a program' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM enrollments WHERE student_id = s.id AND program = p_program AND status = 'active') THEN
    RAISE EXCEPTION 'You are already enrolled in this program' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM applications WHERE student_id = s.id AND program = p_program AND status IN ('pending', 'approved')) THEN
    RAISE EXCEPTION 'You have already asked for this program' USING ERRCODE = '22023';
  END IF;

  INSERT INTO applications (
    student_id, full_name, email, phone, date_of_birth, gender, program, status,
    can_read_quran, tajweed_level, has_studied_arabic, arabic_level, motivation,
    timezone, preferred_slots, preferred_days, preferred_times, availability_notes, submitted_at)
  VALUES (
    s.id, s.full_name, s.email, coalesce(s.phone, ''), s.date_of_birth, s.gender, p_program, 'pending',
    p_can_read_quran, CASE WHEN p_can_read_quran THEN p_tajweed_level END,
    p_has_studied_arabic, CASE WHEN p_has_studied_arabic THEN p_arabic_level END,
    nullif(left(btrim(coalesce(p_motivation, '')), 4000), ''),
    s.timezone, s.preferred_slots, s.preferred_days, s.preferred_times, s.availability_notes, now())
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.request_program(TEXT, BOOLEAN, TEXT, BOOLEAN, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_program(TEXT, BOOLEAN, TEXT, BOOLEAN, TEXT, TEXT) TO authenticated;
