-- In-app class calendar, one class link per teacher, and calendar feeds.
--
-- 1. teachers.meeting_link: the teacher's standing class link (Zoom, Meet,
--    Teams...). Saving it also updates every unfinished class of the
--    teacher's current students, so all existing screens show it.
-- 2. class_events(from, to): dated classes the signed-in user may see
--    (students: their own; teachers: their current students; admins: all).
--    Class rows hold a weekday and a time (New Zealand time) per program
--    week, not a date. Dates follow the same rule as datedSchedules() in
--    src/services/courseItems.js:
--      - a completed class falls on the day it was marked done;
--      - the first week with an unfinished class falls in this calendar week
--        (next week if the week before was finished during this week), and
--        later weeks follow one calendar week apart.
-- 3. calendar_feeds: a private token per person for a calendar subscription
--    link (ICS), served by the calendar-feed edge function.

ALTER TABLE public.teachers ADD COLUMN IF NOT EXISTS meeting_link TEXT;

CREATE TABLE IF NOT EXISTS public.calendar_feeds (
  token UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID NOT NULL UNIQUE REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.calendar_feeds ENABLE ROW LEVEL SECURITY;
-- No policies: read and written only through the functions below.

-- Dated classes visible to p_user between p_from and p_to.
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
    SELECT r.student_id, r.program, min(r.wk) FILTER (WHERE r.status <> 'completed') AS current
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
        WHEN r.status = 'completed' AND r.completed_at IS NOT NULL THEN
          ((r.completed_at AT TIME ZONE 'Pacific/Auckland')::date + COALESCE(r.t, '00:00'::time)) AT TIME ZONE 'Pacific/Auckland'
        WHEN r.status <> 'completed' AND p.current IS NOT NULL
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

REVOKE ALL ON FUNCTION public.class_events_for(UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- The signed-in user's classes.
CREATE OR REPLACE FUNCTION public.class_events(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ)
RETURNS TABLE (
  id UUID, student_id UUID, student_name TEXT, program TEXT, class_type TEXT, week INT,
  starts_at TIMESTAMPTZ, minutes INT, status TEXT, teacher_id UUID, teacher_name TEXT, meeting_link TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$ SELECT * FROM public.class_events_for(auth.uid(), p_from, p_to); $$;

REVOKE ALL ON FUNCTION public.class_events(TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.class_events(TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;

-- Set a teacher's class link: their own (p_teacher NULL), or any teacher's
-- for admins. Unfinished classes of the teacher's current students get it too.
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
    AND cs.status <> 'completed';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.set_meeting_link(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_meeting_link(TEXT, UUID) TO authenticated;

-- The signed-in user's calendar feed token; p_reset gives a new one, so the
-- old link stops working.
CREATE OR REPLACE FUNCTION public.my_calendar_token(p_reset BOOLEAN DEFAULT false)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;
  IF p_reset THEN
    DELETE FROM calendar_feeds WHERE auth_user_id = auth.uid();
  END IF;
  INSERT INTO calendar_feeds (auth_user_id) VALUES (auth.uid()) ON CONFLICT (auth_user_id) DO NOTHING;
  SELECT token INTO v_token FROM calendar_feeds WHERE auth_user_id = auth.uid();
  RETURN v_token;
END;
$$;

REVOKE ALL ON FUNCTION public.my_calendar_token(BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_calendar_token(BOOLEAN) TO authenticated;

-- For the calendar-feed edge function (service role): classes from four
-- weeks ago to four months ahead for the owner of a token.
CREATE OR REPLACE FUNCTION public.calendar_feed(p_token UUID)
RETURNS TABLE (
  id UUID, student_id UUID, student_name TEXT, program TEXT, class_type TEXT, week INT,
  starts_at TIMESTAMPTZ, minutes INT, status TEXT, teacher_id UUID, teacher_name TEXT, meeting_link TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.* FROM calendar_feeds f,
    LATERAL public.class_events_for(f.auth_user_id, now() - interval '28 days', now() + interval '120 days') e
  WHERE f.token = p_token;
$$;

REVOKE ALL ON FUNCTION public.calendar_feed(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calendar_feed(UUID) TO service_role;
