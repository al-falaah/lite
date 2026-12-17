-- Leave and absences (owner, 2026-12-18).
--
-- Teachers record their own leave (a day, or one or more weeks); students request an absence and their
-- teacher approves or declines it. Nothing is skipped: a class that falls on a day of leave or absence
-- moves, with the rest of its program week, to the next free calendar week, and every later week moves
-- with it. Class rows keep no dates (they are worked out from progress), so only the blocked calendar
-- weeks are stored here; class_events_for and the app's datedSchedules skip them.
--
-- A calendar week (Monday to Sunday, NZ) is blocked for a student's program when an approved row of
-- the student's own, or of the teacher assigned to that program, covers a day on which the student has
-- a class.

CREATE TABLE IF NOT EXISTS public.time_away (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID REFERENCES public.teachers (id) ON DELETE CASCADE,
  student_id UUID REFERENCES public.students (id) ON DELETE CASCADE,
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at TIMESTAMPTZ,
  decided_by UUID,
  CHECK ((teacher_id IS NULL) <> (student_id IS NULL)),
  CHECK (ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS time_away_teacher_idx ON public.time_away (teacher_id) WHERE teacher_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS time_away_student_idx ON public.time_away (student_id) WHERE student_id IS NOT NULL;

-- All reads and writes go through the functions below.
ALTER TABLE public.time_away ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.time_away FROM anon, authenticated;

-- The signed-in teacher or student: by login, then by email (as the portals look them up).
CREATE OR REPLACE FUNCTION public._my_teacher_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT t.id FROM teachers t WHERE t.auth_user_id = auth.uid() LIMIT 1),
    (SELECT t.id FROM teachers t WHERE lower(t.email) = lower(auth.jwt() ->> 'email') LIMIT 1));
$$;

CREATE OR REPLACE FUNCTION public._my_student_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT s.id FROM students s WHERE s.auth_user_id = auth.uid() LIMIT 1),
    (SELECT s.id FROM students s WHERE lower(s.email) = lower(auth.jwt() ->> 'email') LIMIT 1));
$$;

CREATE OR REPLACE FUNCTION public._nz_today()
RETURNS DATE LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'Pacific/Auckland')::date; $$;

-- Every blocked calendar week, for every student. Internal: callers filter by viewer.
CREATE OR REPLACE FUNCTION public._blocked_weeks()
RETURNS TABLE (student_id UUID, program TEXT, monday DATE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH assign AS (
    SELECT DISTINCT ON (a.student_id, a.program) a.student_id, a.program, a.teacher_id
    FROM teacher_student_assignments a
    WHERE a.status = 'assigned'
    ORDER BY a.student_id, a.program, a.assigned_at DESC NULLS LAST
  ),
  classdays AS (
    SELECT DISTINCT cs.student_id, cs.program, lower(cs.day_of_week) AS dow
    FROM class_schedules cs
    WHERE cs.week_number IS NOT NULL AND cs.day_of_week IS NOT NULL
  ),
  days AS (
    SELECT a.student_id, a.program, g::date AS d
    FROM time_away ta
    JOIN assign a ON a.teacher_id = ta.teacher_id
    CROSS JOIN generate_series(ta.starts_on, ta.ends_on, interval '1 day') g
    WHERE ta.status = 'approved' AND ta.teacher_id IS NOT NULL
    UNION ALL
    SELECT p.student_id, p.program, g::date
    FROM time_away ta
    JOIN (SELECT DISTINCT c.student_id, c.program FROM classdays c) p ON p.student_id = ta.student_id
    CROSS JOIN generate_series(ta.starts_on, ta.ends_on, interval '1 day') g
    WHERE ta.status = 'approved' AND ta.student_id IS NOT NULL
  )
  SELECT DISTINCT x.student_id, x.program, date_trunc('week', x.d)::date
  FROM days x
  JOIN classdays c ON c.student_id = x.student_id AND c.program = x.program AND c.dow = to_char(x.d, 'FMday');
$$;
REVOKE ALL ON FUNCTION public._blocked_weeks() FROM PUBLIC, anon, authenticated;

-- Blocked weeks the signed-in user may see: staff all, a teacher their students', a student their own.
CREATE OR REPLACE FUNCTION public.my_blocked_weeks()
RETURNS TABLE (student_id UUID, program TEXT, monday DATE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.student_id, b.program, b.monday
  FROM _blocked_weeks() b
  WHERE public.is_admin()
     OR b.student_id = _my_student_id()
     OR EXISTS (SELECT 1 FROM teacher_student_assignments a
                WHERE a.student_id = b.student_id AND a.status = 'assigned' AND a.teacher_id = _my_teacher_id());
$$;
GRANT EXECUTE ON FUNCTION public.my_blocked_weeks() TO authenticated;

-- Leave and absences the signed-in user may see, with names.
CREATE OR REPLACE FUNCTION public.list_time_away()
RETURNS TABLE (id UUID, teacher_id UUID, teacher_name TEXT, student_id UUID, student_name TEXT,
               starts_on DATE, ends_on DATE, note TEXT, status TEXT, created_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT ta.id, ta.teacher_id, t.full_name, ta.student_id, s.full_name, ta.starts_on, ta.ends_on, ta.note, ta.status, ta.created_at
  FROM time_away ta
  LEFT JOIN teachers t ON t.id = ta.teacher_id
  LEFT JOIN students s ON s.id = ta.student_id
  WHERE ta.ends_on >= _nz_today() - 30
    AND (public.is_admin()
      OR ta.teacher_id = _my_teacher_id()
      OR ta.student_id = _my_student_id()
      -- a teacher sees the requests of their students
      OR (ta.student_id IS NOT NULL AND EXISTS (SELECT 1 FROM teacher_student_assignments a
            WHERE a.student_id = ta.student_id AND a.status = 'assigned' AND a.teacher_id = _my_teacher_id()))
      -- a student sees the approved leave of their teachers
      OR (ta.teacher_id IS NOT NULL AND ta.status = 'approved' AND EXISTS (SELECT 1 FROM teacher_student_assignments a
            WHERE a.teacher_id = ta.teacher_id AND a.status = 'assigned' AND a.student_id = _my_student_id())))
  ORDER BY ta.starts_on;
$$;
GRANT EXECUTE ON FUNCTION public.list_time_away() TO authenticated;

-- A teacher records leave. It applies at once to all their students.
CREATE OR REPLACE FUNCTION public.add_leave(p_starts DATE, p_ends DATE, p_note TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_teacher UUID := _my_teacher_id();
  v_id UUID;
BEGIN
  IF v_teacher IS NULL OR NOT EXISTS (SELECT 1 FROM teachers WHERE id = v_teacher AND is_active IS TRUE) THEN
    RAISE EXCEPTION 'Only active teachers can record leave';
  END IF;
  IF p_starts < _nz_today() THEN RAISE EXCEPTION 'Leave cannot start in the past'; END IF;
  IF p_ends < p_starts OR p_ends - p_starts > 62 THEN RAISE EXCEPTION 'Leave must be between one day and nine weeks'; END IF;
  INSERT INTO time_away (teacher_id, starts_on, ends_on, note, status, decided_at, decided_by)
  VALUES (v_teacher, p_starts, p_ends, NULLIF(trim(p_note), ''), 'approved', now(), auth.uid())
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.add_leave(DATE, DATE, TEXT) TO authenticated;

-- A student requests an absence (up to four weeks). Their teacher decides.
CREATE OR REPLACE FUNCTION public.request_absence(p_starts DATE, p_ends DATE, p_note TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student UUID := _my_student_id();
  v_id UUID;
BEGIN
  IF v_student IS NULL THEN RAISE EXCEPTION 'Only students can request an absence'; END IF;
  IF p_starts < _nz_today() THEN RAISE EXCEPTION 'An absence cannot start in the past'; END IF;
  IF p_ends < p_starts OR p_ends - p_starts > 27 THEN RAISE EXCEPTION 'An absence must be between one day and four weeks'; END IF;
  IF EXISTS (SELECT 1 FROM time_away WHERE student_id = v_student AND status IN ('pending', 'approved')
             AND starts_on <= p_ends AND ends_on >= p_starts) THEN
    RAISE EXCEPTION 'You have already requested an absence for these dates';
  END IF;
  INSERT INTO time_away (student_id, starts_on, ends_on, note)
  VALUES (v_student, p_starts, p_ends, NULLIF(trim(p_note), ''))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.request_absence(DATE, DATE, TEXT) TO authenticated;

-- The student's teacher (or staff) approves or declines a request.
CREATE OR REPLACE FUNCTION public.decide_absence(p_id UUID, p_approve BOOLEAN)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_row time_away%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM time_away WHERE id = p_id;
  IF NOT FOUND OR v_row.student_id IS NULL THEN RAISE EXCEPTION 'Request not found'; END IF;
  IF v_row.status <> 'pending' THEN RAISE EXCEPTION 'This request has already been decided'; END IF;
  IF NOT COALESCE(public.is_admin() OR EXISTS (SELECT 1 FROM teacher_student_assignments a
          WHERE a.student_id = v_row.student_id AND a.status = 'assigned' AND a.teacher_id = _my_teacher_id()), false) THEN
    RAISE EXCEPTION 'Only the student''s teacher can decide this request';
  END IF;
  UPDATE time_away SET status = CASE WHEN p_approve THEN 'approved' ELSE 'declined' END,
         decided_at = now(), decided_by = auth.uid()
  WHERE id = p_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.decide_absence(UUID, BOOLEAN) TO authenticated;

-- Remove leave (the teacher, before it ends) or withdraw a request (the student, before it starts).
-- The classes go back to their original dates.
CREATE OR REPLACE FUNCTION public.remove_time_away(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_row time_away%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM time_away WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not found'; END IF;
  -- COALESCE: a caller who is neither teacher nor student gets NULL ids, and NOT (NULL) would let them through.
  IF NOT COALESCE(public.is_admin()
       OR (v_row.teacher_id IS NOT NULL AND v_row.teacher_id = _my_teacher_id() AND v_row.ends_on >= _nz_today())
       OR (v_row.student_id IS NOT NULL AND v_row.student_id = _my_student_id() AND v_row.starts_on > _nz_today()), false) THEN
    RAISE EXCEPTION 'This can no longer be removed';
  END IF;
  DELETE FROM time_away WHERE id = p_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.remove_time_away(UUID) TO authenticated;

-- Calendar dates (from 20261218120000_cancel_class.sql), now skipping blocked weeks: program week
-- current + n falls in the n-th free calendar week from this one (next one if the week before was
-- finished this week).
CREATE OR REPLACE FUNCTION public.class_events_for(p_user UUID, p_from TIMESTAMPTZ, p_to TIMESTAMPTZ)
RETURNS TABLE (
  id UUID,
  student_id UUID,
  student_name TEXT,
  program TEXT,
  class_type TEXT,
  week INT,
  starts_at TIMESTAMPTZ,
  minutes INT,
  status TEXT,
  teacher_id UUID,
  teacher_name TEXT,
  meeting_link TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH viewer AS (
    SELECT
      COALESCE((SELECT p.is_admin FROM profiles p WHERE p.id = p_user), false) AS admin,
      (SELECT t.id FROM teachers t WHERE t.auth_user_id = p_user LIMIT 1) AS teacher,
      (SELECT s.id FROM students s WHERE s.auth_user_id = p_user LIMIT 1) AS student
  ),
  assign AS (
    SELECT DISTINCT ON (a.student_id, a.program) a.student_id, a.program, a.teacher_id
    FROM teacher_student_assignments a
    WHERE a.status = 'assigned'
    ORDER BY a.student_id, a.program, a.assigned_at DESC NULLS LAST
  ),
  r AS (
    SELECT cs.id, cs.student_id, cs.program, cs.class_type, cs.status, cs.completed_at,
           cs.day_of_week, NULLIF(cs.class_time::text, '')::time AS t, cs.meeting_link,
           (cs.academic_year - 1) * (CASE cs.program WHEN 'tajweed' THEN 24 ELSE 52 END) + cs.week_number AS wk,
           asg.teacher_id
    FROM class_schedules cs
    CROSS JOIN viewer v
    LEFT JOIN assign asg ON asg.student_id = cs.student_id AND asg.program = cs.program
    WHERE cs.week_number IS NOT NULL
      AND (v.admin OR cs.student_id = v.student OR (v.teacher IS NOT NULL AND asg.teacher_id = v.teacher))
  ),
  anchor AS (
    SELECT date_trunc('week', now() AT TIME ZONE 'Pacific/Auckland')::date AS monday
  ),
  cur AS (
    SELECT r.student_id, r.program, min(r.wk) FILTER (WHERE r.status NOT IN ('completed', 'cancelled')) AS current,
           max(r.wk) AS last
    FROM r GROUP BY r.student_id, r.program
  ),
  pos AS (
    SELECT c.student_id, c.program, c.current, c.last,
           CASE WHEN EXISTS (
             SELECT 1 FROM r x, anchor a
             WHERE x.student_id = c.student_id AND x.program = c.program
               AND x.wk = c.current - 1 AND x.completed_at IS NOT NULL
               AND (x.completed_at AT TIME ZONE 'Pacific/Auckland')::date >= a.monday
           ) THEN 1 ELSE 0 END AS shift
    FROM cur c
    WHERE c.current IS NOT NULL
  ),
  blocked AS (
    SELECT b.* FROM _blocked_weeks() b WHERE EXISTS (SELECT 1 FROM pos p WHERE p.student_id = b.student_id)
  ),
  slots AS (
    SELECT p.student_id, p.program, (a.monday + 7 * (p.shift + g.i))::date AS mon, g.i
    FROM pos p
    CROSS JOIN anchor a
    CROSS JOIN LATERAL generate_series(0, p.last - p.current + 60) AS g(i)
  ),
  free AS (
    SELECT s.student_id, s.program, s.mon,
           row_number() OVER (PARTITION BY s.student_id, s.program ORDER BY s.i) - 1 AS n
    FROM slots s
    WHERE NOT EXISTS (SELECT 1 FROM blocked b
                      WHERE b.student_id = s.student_id AND b.program = s.program AND b.monday = s.mon)
  ),
  dated AS (
    SELECT r.*,
      CASE
        WHEN r.status IN ('completed', 'cancelled') AND r.completed_at IS NOT NULL THEN
          ((r.completed_at AT TIME ZONE 'Pacific/Auckland')::date + COALESCE(r.t, '00:00'::time)) AT TIME ZONE 'Pacific/Auckland'
        WHEN r.status NOT IN ('completed', 'cancelled') AND f.mon IS NOT NULL
             AND lower(r.day_of_week) IN ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday') THEN
          ((f.mon
            + array_position(ARRAY['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'], lower(r.day_of_week)) - 1
           ) + COALESCE(r.t, '00:00'::time)) AT TIME ZONE 'Pacific/Auckland'
      END AS starts_at
    FROM r
    LEFT JOIN pos p ON p.student_id = r.student_id AND p.program IS NOT DISTINCT FROM r.program
    LEFT JOIN free f ON f.student_id = r.student_id AND f.program IS NOT DISTINCT FROM r.program AND f.n = r.wk - p.current
  )
  SELECT d.id, d.student_id, s.full_name, d.program, d.class_type, d.wk, d.starts_at,
         CASE WHEN d.class_type = 'main' THEN (CASE d.program WHEN 'essentials' THEN 120 ELSE 60 END) ELSE 30 END,
         d.status, d.teacher_id, t.full_name,
         COALESCE(NULLIF(d.meeting_link, ''), t.meeting_link)
  FROM dated d
  JOIN students s ON s.id = d.student_id
  LEFT JOIN teachers t ON t.id = d.teacher_id
  WHERE d.starts_at >= p_from AND d.starts_at < p_to
  ORDER BY d.starts_at;
$$;
