-- Placing students with a teacher: teacher weekly hours, student preferred
-- times as a day x time-of-day grid, and each student's weekly class times.

-- 1. Teacher time zone and weekly hours (in the teacher's time zone).
--    day: 0 = Monday ... 6 = Sunday.
ALTER TABLE public.teachers ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Pacific/Auckland';

CREATE TABLE IF NOT EXISTS public.teacher_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public.teachers (id) ON DELETE CASCADE,
  day SMALLINT NOT NULL CHECK (day BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS teacher_availability_teacher ON public.teacher_availability (teacher_id);
ALTER TABLE public.teacher_availability ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins full access teacher availability" ON public.teacher_availability;
CREATE POLICY "Admins full access teacher availability"
  ON public.teacher_availability FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Teachers manage own availability" ON public.teacher_availability;
CREATE POLICY "Teachers manage own availability"
  ON public.teacher_availability FOR ALL TO authenticated
  USING (teacher_id IN (SELECT id FROM public.teachers WHERE auth_user_id = auth.uid()))
  WITH CHECK (teacher_id IN (SELECT id FROM public.teachers WHERE auth_user_id = auth.uid()));

-- A teacher's own time zone.
CREATE OR REPLACE FUNCTION public.set_my_timezone(p_timezone TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = p_timezone) THEN
    RAISE EXCEPTION 'Unknown time zone' USING ERRCODE = '22023';
  END IF;
  UPDATE teachers SET timezone = p_timezone WHERE auth_user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_my_timezone(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_timezone(TEXT) TO authenticated;

-- 2. Preferred times: 'day:band' keys in the person's own time zone,
--    e.g. {sat:morning, tue:evening}. Bands: morning 6-12, afternoon 12-17,
--    evening 17-21, night 21-24. preferred_days / preferred_times stay
--    filled in for older screens.
ALTER TABLE public.applications ADD COLUMN IF NOT EXISTS preferred_slots TEXT[];
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS preferred_slots TEXT[];

-- A student updates their own preferred times from the portal.
CREATE OR REPLACE FUNCTION public.set_my_preferred_times(
  p_slots TEXT[], p_timezone TEXT, p_days TEXT[], p_times TEXT[], p_notes TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = p_timezone) THEN
    RAISE EXCEPTION 'Unknown time zone' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_slots) s
             WHERE s !~ '^(mon|tue|wed|thu|fri|sat|sun):(morning|afternoon|evening|night)$') THEN
    RAISE EXCEPTION 'Unknown time' USING ERRCODE = '22023';
  END IF;
  UPDATE students
  SET preferred_slots = p_slots,
      timezone = p_timezone,
      preferred_days = p_days,
      preferred_times = p_times,
      availability_notes = NULLIF(btrim(p_notes), '')
  WHERE auth_user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_my_preferred_times(TEXT[], TEXT, TEXT[], TEXT[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_preferred_times(TEXT[], TEXT, TEXT[], TEXT[], TEXT) TO authenticated;

-- 3. Weekly class times (New Zealand time) of every student with a
--    timetable: the main and short class of the first week not yet finished,
--    with the student's current teacher. Used to show who is free when and
--    which groups a new student can join. Admins only.
CREATE OR REPLACE FUNCTION public.weekly_slots()
RETURNS TABLE (
  student_id UUID, student_name TEXT, program TEXT, class_type TEXT,
  day_of_week TEXT, class_time TIME, minutes INT, teacher_id UUID, meeting_link TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH r AS (
    SELECT cs.student_id, cs.program, cs.class_type, cs.day_of_week,
           NULLIF(cs.class_time::text, '')::time AS t, cs.meeting_link,
           (cs.academic_year - 1) * (CASE cs.program WHEN 'tajweed' THEN 24 ELSE 52 END) + cs.week_number AS wk
    FROM class_schedules cs
    WHERE cs.status <> 'completed' AND cs.class_type IN ('main', 'short') AND cs.week_number IS NOT NULL
  ),
  firsts AS (
    SELECT DISTINCT ON (r.student_id, r.program, r.class_type) r.*
    FROM r
    ORDER BY r.student_id, r.program, r.class_type, r.wk
  ),
  assign AS (
    SELECT DISTINCT ON (a.student_id, a.program) a.student_id, a.program, a.teacher_id
    FROM teacher_student_assignments a
    WHERE a.status = 'assigned'
    ORDER BY a.student_id, a.program, a.assigned_at DESC NULLS LAST
  )
  SELECT f.student_id, s.full_name, f.program, f.class_type, f.day_of_week, f.t,
         CASE WHEN f.class_type = 'main' THEN (CASE f.program WHEN 'essentials' THEN 120 ELSE 60 END) ELSE 30 END,
         asg.teacher_id, f.meeting_link
  FROM firsts f
  JOIN students s ON s.id = f.student_id AND s.status = 'enrolled'
  LEFT JOIN assign asg ON asg.student_id = f.student_id AND asg.program = f.program
  WHERE f.t IS NOT NULL AND f.day_of_week IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.weekly_slots() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.weekly_slots() TO authenticated;
