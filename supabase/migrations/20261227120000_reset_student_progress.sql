-- Reset a student's progress in one program, in one transaction.
--
--   p_from_week <= 1 and p_timetable = true: everything, as if newly enrolled.
--     The timetable is deleted (set up a new one), with all lesson, quiz,
--     drill, test, recitation, result and certificate records for the program.
--   p_from_week = N: start again from week N. Classes in week N onward go back
--     to not done (make-up classes there are deleted); progress on items in
--     week N onward is deleted; milestone tests from the first milestone that
--     reaches week N, and the final exam, are deleted; results are recomputed
--     from what is left; any certificate is withdrawn.
--
-- p_keep_milestones: how many milestones end before week N (the app knows the
-- milestone weeks per program). Returns the recitation audio paths to remove
-- from storage, and counts.
CREATE OR REPLACE FUNCTION public.reset_student_progress(
  p_student UUID, p_program TEXT, p_from_week INT, p_keep_milestones INT, p_timetable BOOLEAN
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_auth UUID;
  v_full BOOLEAN := coalesce(p_from_week, 1) <= 1;
  v_wpy INT := CASE p_program WHEN 'tajweed' THEN 24 ELSE 52 END;
  v_items UUID[];
  v_audio TEXT[];
  n_lessons INT; n_quiz INT; n_tests INT; n_recs INT; n_classes INT;
  s RECORD;
  v_scores JSONB; v_avg NUMERIC; v_exam NUMERIC; v_exams INT; v_total NUMERIC; v_status TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT auth_user_id INTO v_auth FROM students WHERE id = p_student;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found' USING ERRCODE = '22023';
  END IF;

  -- The program's lesson items from the reset week on (all of them for a full reset).
  SELECT coalesce(array_agg(ch.id), '{}') INTO v_items
  FROM lesson_chapters ch JOIN lesson_courses c ON c.id = ch.course_id
  WHERE c.program_id = p_program AND (v_full OR ch.week_number >= p_from_week);

  DELETE FROM lesson_progress WHERE student_id = v_auth AND chapter_id = ANY (v_items);
  GET DIAGNOSTICS n_lessons = ROW_COUNT;

  DELETE FROM quiz_drill_attempts
  WHERE student_id = v_auth
    AND (quiz_id IN (SELECT id FROM lesson_quizzes WHERE chapter_id = ANY (v_items))
         OR (v_full AND program = p_program));
  GET DIAGNOSTICS n_quiz = ROW_COUNT;

  SELECT coalesce(array_agg(p), '{}') INTO v_audio FROM (
    SELECT unnest(ARRAY[r.student_audio_url, r.teacher_audio_url]) p
    FROM recitations r
    WHERE r.student_id = p_student AND r.program_id = p_program
      AND (v_full OR r.lesson_item_id = ANY (v_items))
  ) x WHERE p IS NOT NULL;
  DELETE FROM recitations
  WHERE student_id = p_student AND program_id = p_program
    AND (v_full OR lesson_item_id = ANY (v_items));
  GET DIAGNOSTICS n_recs = ROW_COUNT;

  DELETE FROM test_attempts
  WHERE student_id = v_auth AND program_id = p_program
    AND (v_full OR type <> 'milestone' OR milestone_index >= coalesce(p_keep_milestones, 0));
  GET DIAGNOSTICS n_tests = ROW_COUNT;

  DELETE FROM certificates WHERE student_id = v_auth AND program_id = p_program;

  -- Results: recompute from the attempts left (same rules as submit-test).
  DELETE FROM student_program_results WHERE student_id = v_auth AND program_id = p_program;
  IF NOT v_full THEN
    SELECT coalesce(jsonb_object_agg(mi::text, best), '{}'), avg(best)
      INTO v_scores, v_avg
    FROM (SELECT milestone_index mi, max(percentage) best FROM test_attempts
          WHERE student_id = v_auth AND program_id = p_program AND type = 'milestone'
            AND status IN ('completed', 'timed_out')
          GROUP BY milestone_index) m;
    IF v_avg IS NOT NULL THEN
      SELECT max(percentage), count(*) INTO v_exam, v_exams FROM test_attempts
      WHERE student_id = v_auth AND program_id = p_program AND type = 'final_exam' AND status IN ('completed', 'timed_out');
      SELECT * INTO s FROM program_test_settings WHERE program_id = p_program;
      v_status := 'in_progress';
      IF v_exam IS NOT NULL THEN
        v_total := v_avg * coalesce(s.milestone_test_weight, 50) / 100 + v_exam * coalesce(s.final_exam_weight, 50) / 100;
        v_status := CASE WHEN v_total >= coalesce(s.pass_mark, 50) THEN 'passed' ELSE 'failed' END;
      END IF;
      INSERT INTO student_program_results (student_id, program_id, milestone_scores, milestone_average,
        final_exam_score, final_exam_attempts, weighted_total, status, computed_at)
      VALUES (v_auth, p_program, v_scores, v_avg, v_exam, coalesce(v_exams, 0), v_total, v_status, now());
    END IF;
  END IF;

  IF v_full AND p_timetable THEN
    DELETE FROM student_drill_stats WHERE student_id = p_student AND program = p_program;
    DELETE FROM class_schedules WHERE student_id = p_student AND program = p_program;
    GET DIAGNOSTICS n_classes = ROW_COUNT;
  ELSE
    DELETE FROM class_schedules
    WHERE student_id = p_student AND program = p_program AND class_type NOT IN ('main', 'short')
      AND (academic_year - 1) * v_wpy + week_number >= coalesce(p_from_week, 1);
    UPDATE class_schedules SET status = 'scheduled', completed_at = NULL
    WHERE student_id = p_student AND program = p_program AND class_type IN ('main', 'short')
      AND (academic_year - 1) * v_wpy + week_number >= coalesce(p_from_week, 1);
    GET DIAGNOSTICS n_classes = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object('audio', to_jsonb(v_audio), 'lessons', n_lessons, 'quizzes', n_quiz,
    'tests', n_tests, 'recitations', n_recs, 'classes', n_classes);
END;
$$;
REVOKE ALL ON FUNCTION public.reset_student_progress(UUID, TEXT, INT, INT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_student_progress(UUID, TEXT, INT, INT, BOOLEAN) TO authenticated;
