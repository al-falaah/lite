-- Milestone reading tests read live to the teacher (owner, 2027-01-01).
-- The teacher opens a test for a student, in a one-to-one or a group class. The student's own screen shows
-- only the text. The teacher taps a word when a mistake is made; marks are worked out here and stay private
-- until the teacher sends the result. Each test has several versions, so students in one class read
-- different lines and a retest uses new ones. The best mark counts (recalc_program_results).
-- The final reading exam is kept here too (exam = true). It is a separate result: 50% of the final mark,
-- with the milestone tests as the other 50% (program_test_settings).

-- ---------------------------------------------------------------------------
-- 1. The tests (written by qari/v3/test_data.py; version 1 is the printed test)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reading_tests (
  program_id TEXT NOT NULL,
  milestone_index INT NOT NULL CHECK (milestone_index >= 0),
  version INT NOT NULL CHECK (version > 0),
  title TEXT NOT NULL,
  total INT NOT NULL CHECK (total > 0),
  pass_percent INT NOT NULL DEFAULT 80,
  sections JSONB NOT NULL,
  exam BOOLEAN NOT NULL DEFAULT false,            -- the final exam; its milestone_index only orders it after the milestones
  PRIMARY KEY (program_id, milestone_index, version)
);
ALTER TABLE public.reading_tests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reading_tests FROM anon, authenticated;
GRANT SELECT ON public.reading_tests TO authenticated;
DROP POLICY IF EXISTS "Teachers and admins read the tests" ON public.reading_tests;
CREATE POLICY "Teachers and admins read the tests" ON public.reading_tests FOR SELECT TO authenticated
  USING (public.is_admin() OR EXISTS (
    SELECT 1 FROM teacher_student_assignments a JOIN teachers t ON t.id = a.teacher_id
    WHERE t.auth_user_id = auth.uid() AND a.status = 'assigned' AND a.program = reading_tests.program_id));

-- ---------------------------------------------------------------------------
-- 2. A student's reading of a test
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.live_tests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL,
  milestone_index INT NOT NULL,
  version INT,                                   -- empty when the student was absent
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'sent', 'absent')),
  surah TEXT,                                    -- the surah chosen, where the test has one
  marks JSONB NOT NULL DEFAULT '{}',             -- {"section.row.word": ["letter" | "sign" | "pause"]}
  checks JSONB NOT NULL DEFAULT '{}',            -- {"section": [true, false, true]}; missing = given
  note TEXT,
  score INT,
  total INT,
  attempt_id UUID REFERENCES public.test_attempts(id) ON DELETE CASCADE,
  opened_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ,
  CHECK (status = 'absent' OR version IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS live_tests_student ON public.live_tests (student_id, program_id, milestone_index);
CREATE UNIQUE INDEX IF NOT EXISTS live_tests_one_open ON public.live_tests (student_id) WHERE status = 'open';
ALTER TABLE public.live_tests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_tests FROM anon, authenticated;
GRANT SELECT ON public.live_tests TO authenticated;
-- Students never read this table: marking is private until the result is sent to test_attempts.
DROP POLICY IF EXISTS "Teachers and admins read live tests" ON public.live_tests;
CREATE POLICY "Teachers and admins read live tests" ON public.live_tests FOR SELECT TO authenticated
  USING (public.oral_can_grade(student_id));

-- ---------------------------------------------------------------------------
-- 3. Marking
-- ---------------------------------------------------------------------------
-- The marks, part by part. Same rules as src/features/readingTest/score.js (tested against each other).
CREATE OR REPLACE FUNCTION public._live_test_rubric(p_sections JSONB, p_marks JSONB, p_checks JSONB, p_surah TEXT)
RETURNS JSONB LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  s JSONB; v_rows JSONB; v_kind TEXT; v_id TEXT; v_max INT; v_lost INT; v_words JSONB; v_out JSONB := '[]'; v_title TEXT;
BEGIN
  FOR s IN SELECT * FROM jsonb_array_elements(p_sections) LOOP
    v_kind := s ->> 'kind'; v_id := s ->> 'id'; v_title := s ->> 'title'; v_rows := s -> 'rows'; v_words := '[]';
    IF v_kind = 'surah' THEN
      SELECT o -> 'rows', o ->> 'title' INTO v_rows, v_title FROM jsonb_array_elements(s -> 'options') o WHERE o ->> 'id' = p_surah;
      v_title := coalesce(v_title, s ->> 'title');
    END IF;
    WITH m AS (
      SELECT split_part(e.key, '.', 2)::INT r, split_part(e.key, '.', 3)::INT w, k.kind
      FROM jsonb_each(p_marks) e CROSS JOIN LATERAL jsonb_array_elements_text(e.value) k(kind)
      WHERE split_part(e.key, '.', 1) = CASE WHEN v_kind = 'minus' THEN 'verses' ELSE v_id END
    )
    SELECT
      CASE v_kind
        WHEN 'each' THEN (SELECT sum(jsonb_array_length(x)) FROM jsonb_array_elements(v_rows) x)
        WHEN 'phrase' THEN 2 * jsonb_array_length(v_rows)
        WHEN 'verse2' THEN 2 * jsonb_array_length(v_rows)
        WHEN 'verse1' THEN jsonb_array_length(v_rows)
        WHEN 'checks' THEN jsonb_array_length(s -> 'checks')
        ELSE (s ->> 'max')::INT END,
      CASE v_kind
        WHEN 'each' THEN (SELECT count(DISTINCT (r, w)) FROM m)
        WHEN 'phrase' THEN (SELECT count(DISTINCT r) FROM m WHERE kind <> 'pause') + (SELECT count(DISTINCT r) FROM m WHERE kind = 'pause')
        WHEN 'verse2' THEN (SELECT coalesce(sum(least(2, n)), 0) FROM (SELECT count(*) n FROM m GROUP BY r) x)
        WHEN 'verse1' THEN (SELECT count(DISTINCT r) FROM m WHERE kind = 'letter')
        WHEN 'minus' THEN (SELECT count(*) FROM m WHERE kind = s ->> 'mistake')
        WHEN 'checks' THEN (SELECT count(*) FROM jsonb_array_elements(coalesce(p_checks -> v_id, '[]')) c WHERE c = 'false'::jsonb)
        ELSE (SELECT count(*) FROM m) END,
      CASE WHEN v_rows IS NULL THEN '[]'::jsonb ELSE
        (SELECT coalesce(jsonb_agg(jsonb_build_object('w', v_rows -> r ->> w, 'k', kinds) ORDER BY r, w), '[]')
         FROM (SELECT r, w, jsonb_agg(kind ORDER BY kind) kinds FROM m GROUP BY r, w) y) END
    INTO v_max, v_lost, v_words;
    v_out := v_out || jsonb_build_object('source', 'live', 'text', v_title, 'score', greatest(0, v_max - v_lost), 'max', v_max, 'weight', 1, 'words', v_words);
  END LOOP;
  RETURN v_out;
END $$;
REVOKE ALL ON FUNCTION public._live_test_rubric(JSONB, JSONB, JSONB, TEXT) FROM PUBLIC, anon, authenticated;

-- Only real words, real kinds of mistake and real parts of this test are accepted.
CREATE OR REPLACE FUNCTION public._live_test_check(p_sections JSONB, p_marks JSONB, p_checks JSONB, p_surah TEXT)
RETURNS VOID LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE e RECORD; s JSONB; v_rows JSONB;
BEGIN
  IF jsonb_typeof(p_marks) IS DISTINCT FROM 'object' OR jsonb_typeof(p_checks) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Marks are not in the right form'; END IF;
  IF p_surah IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_sections) x CROSS JOIN LATERAL jsonb_array_elements(coalesce(x -> 'options', '[]')) o WHERE o ->> 'id' = p_surah
  ) THEN RAISE EXCEPTION 'That surah is not in this test'; END IF;
  FOR e IN SELECT key, value FROM jsonb_each(p_marks) LOOP
    IF e.key !~ '^[a-z]+\.[0-9]{1,2}\.[0-9]{1,2}$' THEN RAISE EXCEPTION 'Unknown word'; END IF;
    SELECT x INTO s FROM jsonb_array_elements(p_sections) x WHERE x ->> 'id' = split_part(e.key, '.', 1);
    v_rows := s -> 'rows';
    IF s ->> 'kind' = 'surah' THEN SELECT o -> 'rows' INTO v_rows FROM jsonb_array_elements(s -> 'options') o WHERE o ->> 'id' = p_surah; END IF;
    IF v_rows -> split_part(e.key, '.', 2)::INT ->> split_part(e.key, '.', 3)::INT IS NULL THEN RAISE EXCEPTION 'Unknown word'; END IF;
    IF jsonb_typeof(e.value) IS DISTINCT FROM 'array' OR jsonb_array_length(e.value) NOT BETWEEN 1 AND 3
      OR NOT e.value <@ '["letter","sign","pause"]'::jsonb
      OR (SELECT count(DISTINCT v) FROM jsonb_array_elements(e.value) v) <> jsonb_array_length(e.value)
    THEN RAISE EXCEPTION 'Unknown mistake'; END IF;
  END LOOP;
  FOR e IN SELECT key, value FROM jsonb_each(p_checks) LOOP
    SELECT x INTO s FROM jsonb_array_elements(p_sections) x WHERE x ->> 'id' = e.key AND x ->> 'kind' = 'checks';
    IF s IS NULL OR jsonb_typeof(e.value) IS DISTINCT FROM 'array' OR jsonb_array_length(e.value) <> jsonb_array_length(s -> 'checks')
      OR NOT e.value <@ '[true,false]'::jsonb THEN RAISE EXCEPTION 'Unknown check'; END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._live_test_check(JSONB, JSONB, JSONB, TEXT) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Teacher: open, save, send, close, absent
-- ---------------------------------------------------------------------------
-- Opens the test on the student's screen, or carries on with the one already open.
-- Picks a version this student has not read, and the one least used in the last three hours (same class).
CREATE OR REPLACE FUNCTION public.live_test_start(p_student UUID, p_program TEXT, p_milestone INT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o live_tests%ROWTYPE; v_version INT; v_id UUID; v_done INT; v_passed BOOLEAN; v_max INT;
BEGIN
  IF auth.uid() IS NULL OR NOT oral_can_grade(p_student) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM enrollments WHERE student_id = p_student AND program = p_program AND status = 'active') THEN
    RAISE EXCEPTION 'The student is not enrolled in this programme'; END IF;
  IF _student_uid(p_student) IS NULL THEN RAISE EXCEPTION 'The student has no portal account yet'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('live_test'));
  SELECT * INTO o FROM live_tests WHERE student_id = p_student AND status = 'open';
  IF FOUND THEN
    IF o.program_id = p_program AND o.milestone_index = p_milestone THEN RETURN o.id; END IF;
    IF EXISTS (SELECT 1 FROM reading_tests WHERE program_id = o.program_id AND milestone_index = o.milestone_index AND exam) THEN
      RAISE EXCEPTION 'The final exam is still open for this student. Send or close it first.'; END IF;
    RAISE EXCEPTION 'Milestone % is still open for this student. Send or close it first.', o.milestone_index + 1;
  END IF;
  -- The final exam: after every milestone, and again only within the retakes set for the programme.
  IF EXISTS (SELECT 1 FROM reading_tests WHERE program_id = p_program AND milestone_index = p_milestone AND exam) THEN
    IF EXISTS (SELECT 1 FROM reading_tests r WHERE r.program_id = p_program AND NOT r.exam AND NOT EXISTS (
      SELECT 1 FROM test_attempts a WHERE a.student_id = _student_uid(p_student) AND a.program_id = p_program AND a.type = 'milestone'
        AND a.milestone_index = r.milestone_index AND a.status IN ('completed', 'timed_out')))
    THEN RAISE EXCEPTION 'The final exam opens when every milestone test has a result'; END IF;
    SELECT count(*), coalesce(bool_or(l.score * 100 >= r.pass_percent * l.total), false) INTO v_done, v_passed
    FROM live_tests l JOIN reading_tests r ON r.program_id = l.program_id AND r.milestone_index = l.milestone_index AND r.version = l.version
    WHERE l.student_id = p_student AND l.program_id = p_program AND l.milestone_index = p_milestone AND l.status = 'sent';
    IF v_passed THEN RAISE EXCEPTION 'This student has passed the final exam'; END IF;
    SELECT CASE WHEN coalesce(allow_exam_retake, false) THEN 1 + coalesce(max_exam_retakes, 1) ELSE 1 END INTO v_max
    FROM program_test_settings WHERE program_id = p_program;
    IF v_done >= coalesce(v_max, 1) THEN RAISE EXCEPTION 'No retakes are left for the final exam. The dean can change this in Settings.'; END IF;
  END IF;
  SELECT r.version INTO v_version FROM reading_tests r
  WHERE r.program_id = p_program AND r.milestone_index = p_milestone
  ORDER BY
    (SELECT count(*) FROM live_tests l WHERE l.student_id = p_student AND l.program_id = p_program AND l.milestone_index = p_milestone AND l.version = r.version),
    (SELECT count(*) FROM live_tests l WHERE l.program_id = p_program AND l.milestone_index = p_milestone AND l.version = r.version AND l.created_at > now() - interval '3 hours'),
    random()
  LIMIT 1;
  IF v_version IS NULL THEN RAISE EXCEPTION 'There is no reading test for this milestone'; END IF;
  DELETE FROM live_tests WHERE student_id = p_student AND program_id = p_program AND milestone_index = p_milestone AND status = 'absent';
  INSERT INTO live_tests (student_id, program_id, milestone_index, version, opened_by)
  VALUES (p_student, p_program, p_milestone, v_version, auth.uid()) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.live_test_save(p_id UUID, p_marks JSONB, p_checks JSONB, p_surah TEXT, p_note TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l live_tests%ROWTYPE; t reading_tests%ROWTYPE;
BEGIN
  SELECT * INTO l FROM live_tests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT oral_can_grade(l.student_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF l.status <> 'open' THEN RAISE EXCEPTION 'This test is not open'; END IF;
  SELECT * INTO t FROM reading_tests WHERE program_id = l.program_id AND milestone_index = l.milestone_index AND version = l.version;
  PERFORM _live_test_check(t.sections, p_marks, p_checks, p_surah);
  UPDATE live_tests SET marks = p_marks, checks = p_checks, surah = p_surah,
    note = nullif(left(btrim(coalesce(p_note, '')), 1000), ''), updated_at = now() WHERE id = p_id;
END $$;

-- Sends the result to the student. Sending again corrects the same result.
CREATE OR REPLACE FUNCTION public.live_test_send(p_id UUID, p_marks JSONB, p_checks JSONB, p_surah TEXT, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  l live_tests%ROWTYPE; t reading_tests%ROWTYPE; v_auth UUID; v_rubric JSONB; v_score INT; v_pct NUMERIC; v_attempt UUID;
  v_note TEXT := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
BEGIN
  SELECT * INTO l FROM live_tests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT oral_can_grade(l.student_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF l.status = 'absent' THEN RAISE EXCEPTION 'This test is not open'; END IF;
  SELECT * INTO t FROM reading_tests WHERE program_id = l.program_id AND milestone_index = l.milestone_index AND version = l.version;
  PERFORM _live_test_check(t.sections, p_marks, p_checks, p_surah);
  IF p_surah IS NULL AND EXISTS (SELECT 1 FROM jsonb_array_elements(t.sections) s WHERE s ->> 'kind' = 'surah') THEN
    RAISE EXCEPTION 'Choose the surah first'; END IF;
  v_auth := _student_uid(l.student_id);
  IF v_auth IS NULL THEN RAISE EXCEPTION 'The student has no portal account yet'; END IF;
  v_rubric := _live_test_rubric(t.sections, p_marks, p_checks, p_surah);
  SELECT sum((r ->> 'score')::INT) INTO v_score FROM jsonb_array_elements(v_rubric) r;
  v_pct := round(v_score * 100.0 / t.total, 2);
  IF l.attempt_id IS NULL THEN
    INSERT INTO test_attempts (student_id, program_id, type, milestone_index, score, total_questions, percentage, answers,
      status, is_oral, graded_by, oral_notes, started_at, completed_at)
    VALUES (v_auth, l.program_id, CASE WHEN t.exam THEN 'final_exam' ELSE 'milestone' END, CASE WHEN NOT t.exam THEN l.milestone_index END, v_score, t.total, v_pct,
      jsonb_build_object('rubric', v_rubric, 'live', true, 'pass_percent', t.pass_percent),
      'completed', true, auth.uid(), v_note, l.created_at, now()) RETURNING id INTO v_attempt;
  ELSE
    v_attempt := l.attempt_id;
    UPDATE test_attempts SET score = v_score, percentage = v_pct, graded_by = auth.uid(), oral_notes = v_note,
      answers = jsonb_build_object('rubric', v_rubric, 'live', true, 'pass_percent', t.pass_percent) WHERE id = v_attempt;
  END IF;
  UPDATE live_tests SET status = 'sent', marks = p_marks, checks = p_checks, surah = p_surah, note = v_note,
    score = v_score, total = t.total, attempt_id = v_attempt, sent_at = now(), updated_at = now() WHERE id = p_id;
  PERFORM recalc_program_results(v_auth, l.program_id);
  RETURN jsonb_build_object('score', v_score, 'total', t.total, 'percentage', v_pct, 'passed', v_pct >= t.pass_percent);
END $$;

-- Closes an open test without a result.
CREATE OR REPLACE FUNCTION public.live_test_close(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l live_tests%ROWTYPE;
BEGIN
  SELECT * INTO l FROM live_tests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT oral_can_grade(l.student_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF l.status = 'sent' THEN RAISE EXCEPTION 'This result has been sent'; END IF;
  DELETE FROM live_tests WHERE id = p_id;
END $$;

CREATE OR REPLACE FUNCTION public.live_test_absent(p_student UUID, p_program TEXT, p_milestone INT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT oral_can_grade(p_student) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM reading_tests WHERE program_id = p_program AND milestone_index = p_milestone) THEN
    RAISE EXCEPTION 'There is no reading test for this milestone'; END IF;
  IF EXISTS (SELECT 1 FROM live_tests WHERE student_id = p_student AND status = 'open') THEN RAISE EXCEPTION 'Close the open test first'; END IF;
  DELETE FROM live_tests WHERE student_id = p_student AND program_id = p_program AND milestone_index = p_milestone AND status = 'absent';
  INSERT INTO live_tests (student_id, program_id, milestone_index, status, opened_by) VALUES (p_student, p_program, p_milestone, 'absent', auth.uid());
END $$;

-- ---------------------------------------------------------------------------
-- 5. Student: the text of the test open now. No marks, no other versions.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.live_test_mine()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', l.id, 'program', l.program_id, 'milestone', l.milestone_index, 'exam', r.exam, 'title', r.title,
    'sections', (SELECT jsonb_agg(CASE WHEN s ->> 'kind' = 'surah'
        THEN (s - 'options') || coalesce((SELECT jsonb_build_object('rows', o -> 'rows', 'refs', o -> 'refs', 'title', o ->> 'title')
          FROM jsonb_array_elements(s -> 'options') o WHERE o ->> 'id' = l.surah), '{}')
        ELSE s END ORDER BY n)
      FROM jsonb_array_elements(r.sections) WITH ORDINALITY x(s, n) WHERE s ->> 'kind' NOT IN ('checks', 'minus')))
  FROM live_tests l JOIN reading_tests r ON r.program_id = l.program_id AND r.milestone_index = l.milestone_index AND r.version = l.version
  WHERE l.status = 'open' AND auth.uid() IS NOT NULL AND _student_uid(l.student_id) = auth.uid() AND l.updated_at > now() - interval '12 hours'
  LIMIT 1
$$;

DO $$ DECLARE f TEXT; BEGIN
  FOREACH f IN ARRAY ARRAY['live_test_start(uuid,text,int)', 'live_test_save(uuid,jsonb,jsonb,text,text)', 'live_test_send(uuid,jsonb,jsonb,text,text)',
    'live_test_close(uuid)', 'live_test_absent(uuid,text,int)', 'live_test_mine()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

-- Tell the student's page when a test opens, closes or shows a surah; never when a mistake is marked.
DROP TRIGGER IF EXISTS live_notify ON public.live_tests;
CREATE TRIGGER live_notify AFTER INSERT OR DELETE ON public.live_tests FOR EACH ROW EXECUTE FUNCTION public._live_notify('');
DROP TRIGGER IF EXISTS live_notify_change ON public.live_tests;
CREATE TRIGGER live_notify_change AFTER UPDATE ON public.live_tests FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.surah IS DISTINCT FROM NEW.surah) EXECUTE FUNCTION public._live_notify('');

-- ---------------------------------------------------------------------------
-- 6. QARI milestones are read to the teacher
-- ---------------------------------------------------------------------------
UPDATE public.program_test_settings
SET milestone_test_modes = coalesce(milestone_test_modes, '{}') || '{"0":"live","1":"live","2":"live","3":"live","4":"live","5":"live","final_exam":"live"}'
WHERE program_id = 'qari';

-- The tests (words and passages) are not kept here: this repository is public and students
-- must not see them. They are loaded from qari/v3/reading_tests_seed.sql, which stays private.
