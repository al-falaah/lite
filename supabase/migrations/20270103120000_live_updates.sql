-- Live updates for internal communication (owner, 2026-12-20): requests, leave, class changes, marking,
-- feedback, tests, certificates and staff queues show at once, without a refresh.
--
-- A trigger on each table sends a small private broadcast, {table}, to everyone the row concerns:
--   topic 'live:<auth user id>' for the student and their teacher(s), and 'live:staff' for the office.
-- The page then reloads what it shows. No row data is sent, so the broadcast reveals nothing;
-- each page still reads through its usual RPCs and row security.
-- Chat and recitations already use postgres_changes and are left as they are.

-- Who may listen: only to their own topic, and staff (is_admin) to the staff topic.
DROP POLICY IF EXISTS "live updates: own topic" ON realtime.messages;
CREATE POLICY "live updates: own topic" ON realtime.messages
  FOR SELECT TO authenticated
  USING (
    realtime.messages.extension = 'broadcast'
    AND (realtime.topic() = 'live:' || auth.uid()::text
         OR (realtime.topic() = 'live:staff' AND public.is_admin()))
  );

-- Sign-in account of a student or teacher (auth_user_id, else the account with the same email).
CREATE OR REPLACE FUNCTION public._student_uid(p_student UUID)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(s.auth_user_id, (SELECT u.id FROM auth.users u WHERE lower(u.email) = lower(s.email) LIMIT 1))
  FROM students s WHERE s.id = p_student;
$$;
REVOKE ALL ON FUNCTION public._student_uid(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._teacher_uid(p_teacher UUID)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(t.auth_user_id, (SELECT u.id FROM auth.users u WHERE lower(u.email) = lower(t.email) LIMIT 1))
  FROM teachers t WHERE t.id = p_teacher;
$$;
REVOKE ALL ON FUNCTION public._teacher_uid(UUID) FROM PUBLIC, anon, authenticated;

-- The trigger. TG_ARGV[0] = 'staff' also tells the office.
CREATE OR REPLACE FUNCTION public._live_notify()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  j JSONB := to_jsonb(COALESCE(NEW, OLD));
  v_student UUID;
  v_sid UUID; -- students.id
  v_teacher UUID;
  v_program TEXT := COALESCE(j ->> 'program', j ->> 'program_id');
  v_uids UUID[] := '{}';
  v_payload JSONB := jsonb_build_object('table', TG_TABLE_NAME);
  u UUID;
BEGIN
  BEGIN
    v_student := NULLIF(j ->> 'student_id', '')::UUID;
    v_teacher := NULLIF(j ->> 'teacher_id', '')::UUID;

    IF v_student IS NOT NULL THEN
      -- Tests and certificates keep the sign-in id in student_id; other tables keep students.id.
      IF EXISTS (SELECT 1 FROM students WHERE id = v_student) THEN
        v_sid := v_student;
        v_uids := v_uids || _student_uid(v_student);
      ELSE
        v_uids := v_uids || v_student;
        SELECT s.id INTO v_sid FROM students s LEFT JOIN auth.users u ON u.id = v_student
        WHERE s.auth_user_id = v_student OR lower(s.email) = lower(u.email) LIMIT 1;
      END IF;
      -- The student's teacher: for the program, or every current teacher when there is no program.
      IF v_teacher IS NULL THEN
        v_uids := v_uids || ARRAY(
          SELECT _teacher_uid(a.teacher_id) FROM teacher_student_assignments a
          WHERE a.student_id = v_sid AND a.status = 'assigned' AND (v_program IS NULL OR a.program = v_program));
      END IF;
    END IF;

    IF v_teacher IS NOT NULL THEN
      v_uids := v_uids || _teacher_uid(v_teacher);
      -- Teacher leave (no student): their students' classes move.
      IF TG_TABLE_NAME = 'time_away' AND v_student IS NULL THEN
        v_uids := v_uids || ARRAY(
          SELECT _student_uid(a.student_id) FROM teacher_student_assignments a
          WHERE a.teacher_id = v_teacher AND a.status = 'assigned');
      END IF;
    END IF;

    FOR u IN SELECT DISTINCT x FROM unnest(v_uids) x WHERE x IS NOT NULL LOOP
      PERFORM realtime.send(v_payload, 'change', 'live:' || u::text, true);
    END LOOP;
    IF TG_NARGS > 0 AND TG_ARGV[0] = 'staff' THEN
      PERFORM realtime.send(v_payload, 'change', 'live:staff', true);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL; -- a live update must never stop the change itself
  END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._live_notify() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  t TEXT;
  -- table, and whether the office is told as well
  spec TEXT[][] := ARRAY[
    ['class_changes', 'staff'],
    ['time_away', 'staff'],
    ['class_schedules', 'staff'],
    ['week_feedback', ''],
    ['test_attempts', 'staff'],
    ['oral_test_attempts', 'staff'],
    ['student_program_results', 'staff'],
    ['certificates', 'staff'],
    ['teacher_student_assignments', 'staff'],
    ['enrollments', 'staff'],
    ['applications', 'staff'],
    ['store_orders', 'staff']
  ];
  i INT;
BEGIN
  FOR i IN 1 .. array_length(spec, 1) LOOP
    t := spec[i][1];
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS live_notify ON public.%I', t);
    EXECUTE format('CREATE TRIGGER live_notify AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public._live_notify(%L)',
      t, spec[i][2]);
  END LOOP;
END $$;
