-- Cancelling a class.
--
-- A cancelled class (status 'cancelled') no longer has to happen: like a
-- completed class it lets the program week move on. completed_at holds the
-- time it was due, so it stays on the calendar at that time. The office can
-- restore it.

-- Allow 'cancelled' if class_schedules has a status check that does not.
DO $$
DECLARE
  v_name TEXT;
  v_def TEXT;
  v_values TEXT;
BEGIN
  SELECT c.conname, pg_get_constraintdef(c.oid) INTO v_name, v_def
  FROM pg_constraint c
  WHERE c.conrelid = 'public.class_schedules'::regclass AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LIMIT 1;
  IF v_name IS NOT NULL AND v_def NOT ILIKE '%cancelled%' THEN
    SELECT string_agg(DISTINCT quote_literal(s), ', ') INTO v_values
    FROM (
      SELECT status AS s FROM public.class_schedules
      UNION SELECT unnest(ARRAY['scheduled', 'completed', 'cancelled'])
    ) x;
    EXECUTE format('ALTER TABLE public.class_schedules DROP CONSTRAINT %I', v_name);
    EXECUTE format('ALTER TABLE public.class_schedules ADD CONSTRAINT %I CHECK (status IN (%s))', v_name, v_values);
  END IF;
END;
$$;

-- Calendar dates: cancelled counts as finished, dated by completed_at.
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
    SELECT r.student_id, r.program, min(r.wk) FILTER (WHERE r.status NOT IN ('completed', 'cancelled')) AS current
    FROM r GROUP BY r.student_id, r.program
  ),
  pos AS (
    SELECT c.student_id, c.program, c.current,
           CASE WHEN EXISTS (
             SELECT 1 FROM r x, anchor a
             WHERE x.student_id = c.student_id AND x.program = c.program
               AND x.wk = c.current - 1 AND x.completed_at IS NOT NULL
               AND (x.completed_at AT TIME ZONE 'Pacific/Auckland')::date >= a.monday
           ) THEN 1 ELSE 0 END AS shift
    FROM cur c
  ),
  dated AS (
    SELECT r.*,
      CASE
        WHEN r.status IN ('completed', 'cancelled') AND r.completed_at IS NOT NULL THEN
          ((r.completed_at AT TIME ZONE 'Pacific/Auckland')::date + COALESCE(r.t, '00:00'::time)) AT TIME ZONE 'Pacific/Auckland'
        WHEN r.status NOT IN ('completed', 'cancelled') AND p.current IS NOT NULL
             AND lower(r.day_of_week) IN ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday') THEN
          ((a.monday
            + 7 * (r.wk - p.current + p.shift)
            + array_position(ARRAY['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'], lower(r.day_of_week)) - 1
           ) + COALESCE(r.t, '00:00'::time)) AT TIME ZONE 'Pacific/Auckland'
      END AS starts_at
    FROM r
    JOIN pos p ON p.student_id = r.student_id AND p.program IS NOT DISTINCT FROM r.program
    CROSS JOIN anchor a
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


-- Class link: only unfinished classes take a new link.
CREATE OR REPLACE FUNCTION public.set_meeting_link(p_link TEXT, p_teacher UUID DEFAULT NULL)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_teacher UUID;
  v_link TEXT := NULLIF(btrim(p_link), '');
  v_count INT;
BEGIN
  IF p_teacher IS NULL THEN
    SELECT id INTO v_teacher FROM teachers WHERE auth_user_id = auth.uid() LIMIT 1;
  ELSIF public.is_admin() THEN
    v_teacher := p_teacher;
  END IF;
  IF v_teacher IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF v_link IS NOT NULL AND v_link !~* '^https?://' THEN
    v_link := 'https://' || v_link;
  END IF;

  UPDATE teachers SET meeting_link = v_link WHERE id = v_teacher;

  UPDATE class_schedules cs SET meeting_link = v_link
  FROM teacher_student_assignments a
  WHERE a.teacher_id = v_teacher AND a.status = 'assigned'
    AND a.student_id = cs.student_id AND a.program = cs.program
    AND cs.status NOT IN ('completed', 'cancelled');
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;


-- Weekly class times: skip cancelled classes.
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
    WHERE cs.status NOT IN ('completed', 'cancelled') AND cs.class_type IN ('main', 'short') AND cs.week_number IS NOT NULL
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

