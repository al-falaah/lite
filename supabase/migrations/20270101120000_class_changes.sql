-- Rescheduling (owner, 2026-12-20; mockup docs/mockups/reschedule-mockup.html).
--
-- A student asks to move one class to another day or time in the same week (Monday to Sunday, NZ),
-- or to change their regular day and time for main or short classes from a given week on. The
-- teacher assigned to that program approves or declines. A teacher (or an admin) can also move a
-- class directly. An approved change is written to class_schedules (day_of_week, class_time), so
-- every calendar and list picks it up with no other change.

CREATE TABLE IF NOT EXISTS public.class_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students (id) ON DELETE CASCADE,
  program TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('one', 'regular')),
  schedule_id UUID REFERENCES public.class_schedules (id) ON DELETE CASCADE, -- one
  class_type TEXT NOT NULL,                                                   -- main, short (or makeup for one)
  week INT,                                                                   -- overall program week (one: the class's; regular: first week changed)
  from_year INT,                                                              -- regular
  from_week INT,                                                              -- regular
  old_day TEXT,
  old_time TIME,
  old_at TIMESTAMPTZ,                                                         -- one: the class's start before the change
  new_day TEXT NOT NULL,
  new_time TIME NOT NULL,
  new_at TIMESTAMPTZ,                                                         -- one: the new start
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  requested_by TEXT NOT NULL CHECK (requested_by IN ('student', 'teacher')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at TIMESTAMPTZ,
  decided_by UUID,
  CHECK ((kind = 'one' AND schedule_id IS NOT NULL) OR (kind = 'regular' AND from_year IS NOT NULL AND from_week IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS class_changes_student ON public.class_changes (student_id, program);
ALTER TABLE public.class_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.class_changes FROM anon, authenticated;

-- The teacher assigned to a student's program (latest assignment).
CREATE OR REPLACE FUNCTION public._teacher_of(p_student UUID, p_program TEXT)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.teacher_id FROM teacher_student_assignments a
  WHERE a.student_id = p_student AND a.program = p_program AND a.status = 'assigned'
  ORDER BY a.assigned_at DESC NULLS LAST LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public._teacher_of(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- May the signed-in user decide or make changes for this student's program? (assigned active teacher, or admin)
CREATE OR REPLACE FUNCTION public._can_move(p_student UUID, p_program TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.is_admin(), false) OR COALESCE((
    SELECT t.id = _my_teacher_id() AND t.is_active IS TRUE
    FROM teachers t WHERE t.id = _teacher_of(p_student, p_program)
  ), false);
$$;
REVOKE ALL ON FUNCTION public._can_move(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- Start of one class, as the calendars date it.
CREATE OR REPLACE FUNCTION public._class_start(p_schedule UUID)
RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.starts_at FROM class_schedules cs
  JOIN students s ON s.id = cs.student_id
  CROSS JOIN LATERAL class_events_for(
    COALESCE(s.auth_user_id, (SELECT p.id FROM profiles p WHERE p.is_admin LIMIT 1)),
    now() - interval '14 days', now() + interval '3 years') e
  WHERE cs.id = p_schedule AND e.id = p_schedule;
$$;
REVOKE ALL ON FUNCTION public._class_start(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._weekday(p_day TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN lower(trim(p_day)) IN ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')
              THEN initcap(lower(trim(p_day))) END;
$$;

-- Check a change and fill in the before and after. Raises a readable error when it is not possible.
CREATE OR REPLACE FUNCTION public._check_class_change(
  p_student UUID, p_program TEXT, p_kind TEXT, p_schedule UUID, p_class_type TEXT,
  p_from_year INT, p_from_week INT, p_day TEXT, p_date DATE, p_time TIME,
  OUT o_type TEXT, OUT o_week INT, OUT o_old_day TEXT, OUT o_old_time TIME, OUT o_old_at TIMESTAMPTZ,
  OUT o_new_day TEXT, OUT o_new_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r class_schedules%ROWTYPE;
  v_monday DATE;
  v_per INT := CASE p_program WHEN 'tajweed' THEN 24 ELSE 52 END;
BEGIN
  IF p_time IS NULL THEN RAISE EXCEPTION 'Choose a new time'; END IF;
  IF p_kind = 'one' THEN
    SELECT * INTO r FROM class_schedules WHERE id = p_schedule AND student_id = p_student AND program = p_program;
    IF NOT FOUND OR r.status IN ('completed', 'cancelled') THEN RAISE EXCEPTION 'This class can no longer be moved'; END IF;
    o_old_at := _class_start(p_schedule);
    IF o_old_at IS NULL THEN RAISE EXCEPTION 'This class has no date yet'; END IF;
    IF p_date IS NULL THEN RAISE EXCEPTION 'Choose a new day'; END IF;
    v_monday := date_trunc('week', o_old_at AT TIME ZONE 'Pacific/Auckland')::date;
    IF p_date < v_monday OR p_date > v_monday + 6 THEN RAISE EXCEPTION 'A class can only move within its own week (Monday to Sunday)'; END IF;
    o_new_at := (p_date + p_time) AT TIME ZONE 'Pacific/Auckland';
    IF o_new_at <= now() THEN RAISE EXCEPTION 'The new time has already passed'; END IF;
    IF o_new_at = o_old_at THEN RAISE EXCEPTION 'The new time is the same as the current one'; END IF;
    o_type := r.class_type;
    o_week := (r.academic_year - 1) * v_per + r.week_number;
    o_old_day := r.day_of_week;
    o_old_time := NULLIF(r.class_time::text, '')::time;
    o_new_day := trim(to_char(p_date, 'FMDay'));
  ELSIF p_kind = 'regular' THEN
    IF p_class_type NOT IN ('main', 'short') THEN RAISE EXCEPTION 'Choose the main or the short class'; END IF;
    o_new_day := _weekday(p_day);
    IF o_new_day IS NULL THEN RAISE EXCEPTION 'Choose a new day'; END IF;
    SELECT * INTO r FROM class_schedules
    WHERE student_id = p_student AND program = p_program AND class_type = p_class_type
      AND status NOT IN ('completed', 'cancelled') AND (academic_year, week_number) >= (p_from_year, p_from_week)
    ORDER BY academic_year, week_number LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'There are no classes left to change from that week'; END IF;
    IF lower(r.day_of_week) = lower(o_new_day) AND NULLIF(r.class_time::text, '')::time = p_time THEN
      RAISE EXCEPTION 'The new day and time are the same as the current ones';
    END IF;
    o_type := p_class_type;
    o_week := (p_from_year - 1) * v_per + p_from_week;
    o_old_day := r.day_of_week;
    o_old_time := NULLIF(r.class_time::text, '')::time;
  ELSE
    RAISE EXCEPTION 'Unknown change';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public._check_class_change(UUID, TEXT, TEXT, UUID, TEXT, INT, INT, TEXT, DATE, TIME) FROM PUBLIC, anon, authenticated;

-- Write an approved change to the timetable.
CREATE OR REPLACE FUNCTION public._apply_class_change(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c class_changes%ROWTYPE;
BEGIN
  SELECT * INTO c FROM class_changes WHERE id = p_id;
  IF c.kind = 'one' THEN
    UPDATE class_schedules SET day_of_week = c.new_day, class_time = c.new_time WHERE id = c.schedule_id;
  ELSE
    UPDATE class_schedules SET day_of_week = c.new_day, class_time = c.new_time
    WHERE student_id = c.student_id AND program = c.program AND class_type = c.class_type
      AND status NOT IN ('completed', 'cancelled') AND (academic_year, week_number) >= (c.from_year, c.from_week);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public._apply_class_change(UUID) FROM PUBLIC, anon, authenticated;

-- A student asks for a change. Their teacher decides.
CREATE OR REPLACE FUNCTION public.request_class_change(
  p_program TEXT, p_kind TEXT, p_schedule UUID DEFAULT NULL, p_class_type TEXT DEFAULT NULL,
  p_from_year INT DEFAULT NULL, p_from_week INT DEFAULT NULL, p_day TEXT DEFAULT NULL,
  p_date DATE DEFAULT NULL, p_time TIME DEFAULT NULL, p_note TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student UUID := _my_student_id();
  k RECORD;
  v_id UUID;
BEGIN
  IF v_student IS NULL THEN RAISE EXCEPTION 'Only students can request a change'; END IF;
  IF NOT EXISTS (SELECT 1 FROM enrollments WHERE student_id = v_student AND program = p_program AND status = 'active') THEN
    RAISE EXCEPTION 'You are not enrolled in this program';
  END IF;
  IF _teacher_of(v_student, p_program) IS NULL THEN RAISE EXCEPTION 'You have no teacher for this program yet'; END IF;
  SELECT * INTO k FROM _check_class_change(v_student, p_program, p_kind, p_schedule, p_class_type, p_from_year, p_from_week, p_day, p_date, p_time);
  IF EXISTS (SELECT 1 FROM class_changes WHERE student_id = v_student AND program = p_program AND status = 'pending'
             AND ((p_kind = 'one' AND kind = 'one' AND schedule_id = p_schedule)
               OR (p_kind = 'regular' AND kind = 'regular' AND class_type = k.o_type))) THEN
    RAISE EXCEPTION 'You already have a request waiting for this class';
  END IF;
  INSERT INTO class_changes (student_id, program, kind, schedule_id, class_type, week, from_year, from_week,
                             old_day, old_time, old_at, new_day, new_time, new_at, note, requested_by)
  VALUES (v_student, p_program, p_kind, CASE WHEN p_kind = 'one' THEN p_schedule END, k.o_type, k.o_week,
          CASE WHEN p_kind = 'regular' THEN p_from_year END, CASE WHEN p_kind = 'regular' THEN p_from_week END,
          k.o_old_day, k.o_old_time, k.o_old_at, k.o_new_day, p_time, k.o_new_at, NULLIF(trim(p_note), ''), 'student')
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.request_class_change(TEXT, TEXT, UUID, TEXT, INT, INT, TEXT, DATE, TIME, TEXT) TO authenticated;

-- A teacher (or admin) moves a class directly.
CREATE OR REPLACE FUNCTION public.move_class(
  p_student UUID, p_program TEXT, p_kind TEXT, p_schedule UUID DEFAULT NULL, p_class_type TEXT DEFAULT NULL,
  p_from_year INT DEFAULT NULL, p_from_week INT DEFAULT NULL, p_day TEXT DEFAULT NULL,
  p_date DATE DEFAULT NULL, p_time TIME DEFAULT NULL, p_note TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k RECORD;
  v_id UUID;
BEGIN
  IF NOT _can_move(p_student, p_program) THEN RAISE EXCEPTION 'Only the student''s teacher can move this class'; END IF;
  SELECT * INTO k FROM _check_class_change(p_student, p_program, p_kind, p_schedule, p_class_type, p_from_year, p_from_week, p_day, p_date, p_time);
  INSERT INTO class_changes (student_id, program, kind, schedule_id, class_type, week, from_year, from_week,
                             old_day, old_time, old_at, new_day, new_time, new_at, note, requested_by, status, decided_at, decided_by)
  VALUES (p_student, p_program, p_kind, CASE WHEN p_kind = 'one' THEN p_schedule END, k.o_type, k.o_week,
          CASE WHEN p_kind = 'regular' THEN p_from_year END, CASE WHEN p_kind = 'regular' THEN p_from_week END,
          k.o_old_day, k.o_old_time, k.o_old_at, k.o_new_day, p_time, k.o_new_at, NULLIF(trim(p_note), ''),
          'teacher', 'approved', now(), auth.uid())
  RETURNING id INTO v_id;
  PERFORM _apply_class_change(v_id);
  -- A pending request for the same class is settled by this move.
  UPDATE class_changes SET status = 'declined', decided_at = now(), decided_by = auth.uid()
  WHERE id <> v_id AND status = 'pending' AND student_id = p_student AND program = p_program
    AND ((p_kind = 'one' AND kind = 'one' AND schedule_id = p_schedule) OR (p_kind = 'regular' AND kind = 'regular' AND class_type = k.o_type));
  RETURN v_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.move_class(UUID, TEXT, TEXT, UUID, TEXT, INT, INT, TEXT, DATE, TIME, TEXT) TO authenticated;

-- The teacher (or an admin) approves or declines a request. Approving checks it again and applies it.
CREATE OR REPLACE FUNCTION public.decide_class_change(p_id UUID, p_approve BOOLEAN)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c class_changes%ROWTYPE;
  k RECORD;
BEGIN
  SELECT * INTO c FROM class_changes WHERE id = p_id;
  IF NOT FOUND OR c.status <> 'pending' THEN RAISE EXCEPTION 'This request has already been decided'; END IF;
  IF NOT _can_move(c.student_id, c.program) THEN RAISE EXCEPTION 'Only the student''s teacher can decide this request'; END IF;
  IF p_approve THEN
    SELECT * INTO k FROM _check_class_change(c.student_id, c.program, c.kind, c.schedule_id, c.class_type, c.from_year, c.from_week,
      c.new_day, (c.new_at AT TIME ZONE 'Pacific/Auckland')::date, c.new_time);
    UPDATE class_changes SET old_day = k.o_old_day, old_time = k.o_old_time, old_at = k.o_old_at WHERE id = p_id;
    PERFORM _apply_class_change(p_id);
  END IF;
  UPDATE class_changes SET status = CASE WHEN p_approve THEN 'approved' ELSE 'declined' END,
    decided_at = now(), decided_by = auth.uid() WHERE id = p_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.decide_class_change(UUID, BOOLEAN) TO authenticated;

-- A student withdraws their own request while it waits.
CREATE OR REPLACE FUNCTION public.withdraw_class_change(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM class_changes WHERE id = p_id AND status = 'pending' AND student_id = _my_student_id();
  IF NOT FOUND THEN RAISE EXCEPTION 'This request can no longer be withdrawn'; END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.withdraw_class_change(UUID) TO authenticated;

-- Changes the signed-in user may see: their own (student), their students' (teacher), all (admin).
-- Recent and upcoming only.
CREATE OR REPLACE FUNCTION public.list_class_changes()
RETURNS TABLE (id UUID, student_id UUID, student_name TEXT, program TEXT, kind TEXT, class_type TEXT, week INT,
               from_year INT, from_week INT, old_day TEXT, old_time TIME, old_at TIMESTAMPTZ,
               new_day TEXT, new_time TIME, new_at TIMESTAMPTZ, note TEXT, status TEXT, requested_by TEXT,
               created_at TIMESTAMPTZ, decided_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id, c.student_id, s.full_name, c.program, c.kind, c.class_type, c.week, c.from_year, c.from_week,
         c.old_day, c.old_time, c.old_at, c.new_day, c.new_time, c.new_at, c.note, c.status, c.requested_by,
         c.created_at, c.decided_at
  FROM class_changes c
  JOIN students s ON s.id = c.student_id
  WHERE (c.created_at >= now() - interval '30 days' OR c.new_at >= now())
    AND (public.is_admin()
      OR c.student_id = _my_student_id()
      OR (_my_teacher_id() IS NOT NULL AND _teacher_of(c.student_id, c.program) = _my_teacher_id()))
  ORDER BY c.created_at DESC;
$$;
GRANT EXECUTE ON FUNCTION public.list_class_changes() TO authenticated;

-- What the form needs to suggest free times: the teacher's weekly hours (in the teacher's time zone,
-- day 0 = Monday), the teacher's classes from p_from to p_to, and each student's regular class times.
-- Student names are not returned. For the student themselves, their teacher, or an admin.
CREATE OR REPLACE FUNCTION public.class_change_options(p_student UUID, p_program TEXT, p_from TIMESTAMPTZ, p_to TIMESTAMPTZ)
RETURNS TABLE (row_kind TEXT, day INT, start_time TIME, end_time TIME, tz TEXT,
               schedule_id UUID, starts_at TIMESTAMPTZ, minutes INT, mine BOOLEAN, class_type TEXT, day_name TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_teacher UUID := _teacher_of(p_student, p_program);
  v_auth UUID;
BEGIN
  IF NOT (p_student = _my_student_id() OR _can_move(p_student, p_program)) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF v_teacher IS NULL THEN RETURN; END IF;
  IF p_to - p_from > interval '15 days' THEN p_to := p_from + interval '15 days'; END IF;
  SELECT t.auth_user_id INTO v_auth FROM teachers t WHERE t.id = v_teacher;

  RETURN QUERY
  SELECT 'hours'::text, a.day::int, a.start_time, a.end_time, COALESCE(t.timezone, 'Pacific/Auckland'),
         NULL::uuid, NULL::timestamptz, NULL::int, NULL::boolean, NULL::text, NULL::text
  FROM teacher_availability a JOIN teachers t ON t.id = a.teacher_id
  WHERE a.teacher_id = v_teacher;

  IF v_auth IS NOT NULL THEN
    RETURN QUERY
    SELECT 'class'::text, NULL::int, NULL::time, NULL::time, NULL::text,
           e.id, e.starts_at, e.minutes, e.student_id = p_student, e.class_type, NULL::text
    FROM class_events_for(v_auth, p_from, p_to) e
    WHERE e.teacher_id = v_teacher AND e.status NOT IN ('cancelled');
  END IF;

  -- Regular times: each of the teacher's students' next unfinished main and short class.
  RETURN QUERY
  SELECT DISTINCT ON (cs.student_id, cs.program, cs.class_type)
         'weekly'::text, NULL::int, NULLIF(cs.class_time::text, '')::time, NULL::time, NULL::text,
         NULL::uuid, NULL::timestamptz,
         CASE WHEN cs.class_type = 'main' THEN (CASE cs.program WHEN 'essentials' THEN 120 ELSE 60 END) ELSE 30 END,
         cs.student_id = p_student, cs.class_type, cs.day_of_week
  FROM class_schedules cs
  JOIN teacher_student_assignments a ON a.student_id = cs.student_id AND a.program = cs.program
       AND a.status = 'assigned' AND a.teacher_id = v_teacher
  WHERE cs.status NOT IN ('completed', 'cancelled') AND cs.class_type IN ('main', 'short') AND cs.week_number IS NOT NULL
  ORDER BY cs.student_id, cs.program, cs.class_type, cs.academic_year, cs.week_number;
END;
$$;
GRANT EXECUTE ON FUNCTION public.class_change_options(UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;
