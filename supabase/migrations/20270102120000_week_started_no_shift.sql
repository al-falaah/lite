-- Class dates: a week already started stays in this calendar week (owner, 2026-12-20).
--
-- class_events_for put the first unfinished program week in next calendar week whenever the week
-- before was marked done this week. When a teacher marks last week's classes late, in the same week
-- as some of this week's, that pushed the rest of this week's classes a week too far. Now the shift
-- applies only when no class of that week is done yet. Same rule as datedSchedules in
-- src/services/courseItems.js.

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
           ) AND NOT EXISTS (
             -- a week already started stays in this calendar week
             SELECT 1 FROM r y
             WHERE y.student_id = c.student_id AND y.program = c.program
               AND y.wk = c.current AND y.status IN ('completed', 'cancelled')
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
