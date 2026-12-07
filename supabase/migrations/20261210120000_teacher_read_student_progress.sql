-- Teachers can read lesson progress and quiz attempts of the students assigned
-- to them, so the teacher portal can show each student's overdue items.
-- Both tables key rows by the student's auth user id.

DROP POLICY IF EXISTS "Teachers read assigned students lesson progress" ON lesson_progress;
CREATE POLICY "Teachers read assigned students lesson progress"
  ON lesson_progress FOR SELECT
  TO authenticated
  USING (
    student_id IN (
      SELECT s.auth_user_id
      FROM teacher_student_assignments tsa
      JOIN teachers t ON t.id = tsa.teacher_id
      JOIN students s ON s.id = tsa.student_id
      WHERE t.auth_user_id = auth.uid()
        AND tsa.status = 'assigned'
        AND s.auth_user_id IS NOT NULL
    )
  );

DROP POLICY IF EXISTS "Teachers read assigned students quiz attempts" ON quiz_drill_attempts;
CREATE POLICY "Teachers read assigned students quiz attempts"
  ON quiz_drill_attempts FOR SELECT
  TO authenticated
  USING (
    student_id IN (
      SELECT s.auth_user_id
      FROM teacher_student_assignments tsa
      JOIN teachers t ON t.id = tsa.teacher_id
      JOIN students s ON s.id = tsa.student_id
      WHERE t.auth_user_id = auth.uid()
        AND tsa.status = 'assigned'
        AND s.auth_user_id IS NOT NULL
    )
  );
