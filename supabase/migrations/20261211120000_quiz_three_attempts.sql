-- Lesson quizzes: three attempts per student, pass mark 80%, no leaderboard.
--
-- quiz_drill_attempts keeps one row per (student, quiz): the last score,
-- the best score, whether any attempt passed, and how many attempts were used.
-- record_quiz_drill_attempt refuses a fourth attempt.

ALTER TABLE quiz_drill_attempts ADD COLUMN IF NOT EXISTS best_score INT;
ALTER TABLE quiz_drill_attempts ADD COLUMN IF NOT EXISTS passed BOOLEAN NOT NULL DEFAULT false;

UPDATE quiz_drill_attempts
SET best_score = COALESCE(best_score, score),
    passed = passed OR (total_questions > 0 AND score * 100 >= total_questions * 80);

-- Earlier plays had no limit. Cap the counter at 3 so the limit applies from
-- here on without wiping anyone's record.
UPDATE quiz_drill_attempts SET attempts_count = LEAST(attempts_count, 3);

CREATE OR REPLACE FUNCTION record_quiz_drill_attempt(
  p_quiz_id UUID,
  p_program TEXT,
  p_score INT,
  p_total_questions INT,
  p_xp INT,
  p_time_seconds INT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_attempt_id UUID;
  v_used INT;
  v_pass BOOLEAN := p_total_questions > 0 AND p_score * 100 >= p_total_questions * 80;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM enrollments e
    JOIN students s ON s.id = e.student_id
    WHERE s.auth_user_id = v_user_id
      AND e.program = p_program
      AND e.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Not enrolled in program %', p_program;
  END IF;

  SELECT attempts_count INTO v_used
  FROM quiz_drill_attempts
  WHERE student_id = v_user_id AND quiz_id = p_quiz_id
  FOR UPDATE;

  IF COALESCE(v_used, 0) >= 3 THEN
    RAISE EXCEPTION 'No attempts left';
  END IF;

  INSERT INTO quiz_drill_attempts (
    student_id, quiz_id, program, score, best_score, passed, total_questions, xp, time_seconds,
    attempts_count, last_played_at, first_played_at
  )
  VALUES (
    v_user_id, p_quiz_id, p_program, p_score, p_score, v_pass, p_total_questions, 0, p_time_seconds,
    1, now(), now()
  )
  ON CONFLICT (student_id, quiz_id) DO UPDATE
  SET score = EXCLUDED.score,
      best_score = GREATEST(COALESCE(quiz_drill_attempts.best_score, 0), EXCLUDED.score),
      passed = quiz_drill_attempts.passed OR EXCLUDED.passed,
      total_questions = EXCLUDED.total_questions,
      time_seconds = EXCLUDED.time_seconds,
      attempts_count = quiz_drill_attempts.attempts_count + 1,
      last_played_at = now()
  RETURNING id INTO v_attempt_id;

  RETURN v_attempt_id;
END $$;

GRANT EXECUTE ON FUNCTION record_quiz_drill_attempt(UUID, TEXT, INT, INT, INT, INT) TO authenticated;

-- No leaderboard: students read only their own attempts.
DROP FUNCTION IF EXISTS get_quiz_leaderboard(UUID, TEXT, INT);

DROP POLICY IF EXISTS "Students see attempts in their programs" ON quiz_drill_attempts;
DROP POLICY IF EXISTS "Students read own quiz attempts" ON quiz_drill_attempts;
CREATE POLICY "Students read own quiz attempts"
  ON quiz_drill_attempts FOR SELECT
  TO authenticated
  USING (auth.uid() = student_id);
