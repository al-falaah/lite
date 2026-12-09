-- Recorded oral tests and the tajweed question bank.
--
-- 1. tajweed_topics: the rules a question can ask about (Arabic name,
--    transliteration, family for wrong options, rules never offered as
--    wrong options for each other).
-- 2. tajweed_bank: one row per marked word(s) in an āyah, taken from the
--    tajweed notes in quran_tajweed_aya. Pending until the academic dean or
--    director approves it; only approved rows are drawn into tests.
-- 3. program_test_settings.oral_config: per test, the topics, pool size and
--    how many the student answers. Same keys as milestone_test_modes
--    ("0".."n", "final_exam").
-- 4. oral_test_attempts / oral_test_readings: a student's draw, choices,
--    recordings, answers and the teacher's marks. Students reach these only
--    through the functions below, so the answers never reach the browser
--    before submission.
-- 5. When the teacher sends the result, a test_attempts row is written
--    (is_oral = true) and student_program_results is recomputed, the same
--    way submit-test does it. Existing oral results stay as they are.
-- 6. EASI milestone tests switch to written.

-- ---------------------------------------------------------------------------
-- 1-2. Topics and bank
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tajweed_topics (
  id TEXT PRIMARY KEY,
  family TEXT NOT NULL,              -- noon | meem | madd | other
  name_ar TEXT NOT NULL,
  translit TEXT NOT NULL,
  name_en TEXT NOT NULL,
  clash TEXT[] NOT NULL DEFAULT '{}', -- never used as a wrong option for these
  sort INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.tajweed_bank (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sura INT NOT NULL,
  aya INT NOT NULL,
  topic_id TEXT NOT NULL REFERENCES public.tajweed_topics(id) ON DELETE CASCADE,
  word_from INT NOT NULL,            -- 0-based word positions in aya_text split on spaces
  word_to INT NOT NULL,
  words TEXT NOT NULL,
  also TEXT[] NOT NULL DEFAULT '{}', -- other rules noted on the same words
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'removed')),
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sura, aya, topic_id, word_from)
);
CREATE INDEX IF NOT EXISTS tajweed_bank_topic_status ON public.tajweed_bank (topic_id, status);
CREATE INDEX IF NOT EXISTS tajweed_bank_place ON public.tajweed_bank (sura, aya);

ALTER TABLE public.tajweed_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tajweed_bank ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Signed-in users read topics" ON public.tajweed_topics;
CREATE POLICY "Signed-in users read topics" ON public.tajweed_topics
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admins manage topics" ON public.tajweed_topics;
CREATE POLICY "Admins manage topics" ON public.tajweed_topics
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins manage the bank" ON public.tajweed_bank;
CREATE POLICY "Admins manage the bank" ON public.tajweed_bank
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Counts per topic and status, for the review page and test settings.
CREATE OR REPLACE FUNCTION public.tajweed_bank_counts()
RETURNS TABLE (topic_id TEXT, status TEXT, n BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT b.topic_id, b.status, count(*) FROM tajweed_bank b
  WHERE public.is_admin()
  GROUP BY b.topic_id, b.status
$$;

-- Approve / remove / reset several rows at once.
CREATE OR REPLACE FUNCTION public.tajweed_bank_review(p_ids UUID[], p_status TEXT)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE n INT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF p_status NOT IN ('pending', 'approved', 'removed') THEN RAISE EXCEPTION 'Bad status'; END IF;
  UPDATE tajweed_bank SET status = p_status,
    reviewed_by = CASE WHEN p_status = 'pending' THEN NULL ELSE auth.uid() END,
    reviewed_at = CASE WHEN p_status = 'pending' THEN NULL ELSE now() END
  WHERE id = ANY (p_ids);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Settings
-- ---------------------------------------------------------------------------
ALTER TABLE public.program_test_settings ADD COLUMN IF NOT EXISTS oral_config JSONB NOT NULL DEFAULT '{}';

-- ---------------------------------------------------------------------------
-- 4. Attempts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.oral_test_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  auth_user_id UUID NOT NULL,
  program_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('milestone', 'final_exam')),
  milestone_index INT,
  answer_count INT NOT NULL,
  draw JSONB NOT NULL,               -- [{n, sura, from, to, questions:[{q, bank_id, aya, from, to, topic, options}]}]
  chosen INT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'graded')),
  theory_score NUMERIC(6,2),
  reading_score NUMERIC(6,2),
  percentage NUMERIC(5,2),
  note TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at TIMESTAMPTZ,
  graded_at TIMESTAMPTZ,
  graded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  test_attempt_id UUID REFERENCES public.test_attempts(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS oral_test_attempts_student ON public.oral_test_attempts (student_id, program_id);
CREATE INDEX IF NOT EXISTS oral_test_attempts_status ON public.oral_test_attempts (status);

CREATE TABLE IF NOT EXISTS public.oral_test_readings (
  attempt_id UUID NOT NULL REFERENCES public.oral_test_attempts(id) ON DELETE CASCADE,
  n INT NOT NULL,
  audio_path TEXT,
  answers JSONB NOT NULL DEFAULT '{}', -- {"1": "izhar-halqi", ...} by question number
  theory_points NUMERIC(4,2),
  reading_mark NUMERIC(3,1) CHECK (reading_mark BETWEEN 0 AND 5),
  note TEXT,
  teacher_audio_path TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (attempt_id, n)
);

ALTER TABLE public.oral_test_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oral_test_readings ENABLE ROW LEVEL SECURITY;

-- Staff read directly (the Grade list); students only through oral_test_view.
DROP POLICY IF EXISTS "Teachers and admins read oral attempts" ON public.oral_test_attempts;
CREATE POLICY "Teachers and admins read oral attempts" ON public.oral_test_attempts
  FOR SELECT TO authenticated
  USING (public.is_admin() OR student_id IN (SELECT public.my_assigned_student_ids()));
DROP POLICY IF EXISTS "Teachers and admins read oral readings" ON public.oral_test_readings;
CREATE POLICY "Teachers and admins read oral readings" ON public.oral_test_readings
  FOR SELECT TO authenticated
  USING (attempt_id IN (SELECT id FROM public.oral_test_attempts a
    WHERE public.is_admin() OR a.student_id IN (SELECT public.my_assigned_student_ids())));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.oral_word_count(p_text TEXT)
RETURNS INT LANGUAGE sql IMMUTABLE
AS $$ SELECT coalesce(array_length(regexp_split_to_array(btrim(coalesce(p_text, '')), '\s+'), 1), 0) $$;

-- The passage: the āyah with the rule, then the next āyāt of the sūrah while
-- the passage stays within 40 words (at most 3 more āyāt).
CREATE OR REPLACE FUNCTION public.oral_passage_end(p_sura INT, p_aya INT)
RETURNS INT LANGUAGE plpgsql STABLE SET search_path = public
AS $$
DECLARE v_words INT; v_end INT := p_aya; r RECORD;
BEGIN
  SELECT oral_word_count(aya_text) INTO v_words FROM quran_tajweed_aya WHERE sura_number = p_sura AND aya_number = p_aya;
  FOR r IN SELECT aya_number, oral_word_count(aya_text) w FROM quran_tajweed_aya
           WHERE sura_number = p_sura AND aya_number > p_aya AND aya_number <= p_aya + 3 ORDER BY aya_number LOOP
    EXIT WHEN coalesce(v_words, 0) + r.w > 40;
    v_words := coalesce(v_words, 0) + r.w; v_end := r.aya_number;
  END LOOP;
  RETURN v_end;
END $$;

-- Four options: the answer and three wrong ones, from the same family first.
-- Never a rule that clashes with the answer or is also noted on those words.
CREATE OR REPLACE FUNCTION public.oral_options(p_topic TEXT, p_also TEXT[])
RETURNS JSONB LANGUAGE sql VOLATILE SET search_path = public
AS $$
  WITH t AS (SELECT * FROM tajweed_topics WHERE id = p_topic),
  wrong AS (
    SELECT o.id FROM tajweed_topics o, t
    WHERE o.id <> t.id AND NOT o.id = ANY (t.clash) AND NOT t.id = ANY (o.clash)
      AND NOT o.id = ANY (coalesce(p_also, '{}'))
    ORDER BY (o.family = t.family) DESC, random() LIMIT 3
  )
  SELECT jsonb_agg(id ORDER BY random()) FROM (SELECT id FROM wrong UNION ALL SELECT p_topic) x
$$;

-- Is the signed-in user allowed to grade this student's tests?
CREATE OR REPLACE FUNCTION public.oral_can_grade(p_student UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT public.is_admin() OR p_student IN (SELECT public.my_assigned_student_ids()) $$;

-- Same rules as submit-test / record-oral-score.
CREATE OR REPLACE FUNCTION public.recalc_program_results(p_auth UUID, p_program TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  s RECORD; v_scores JSONB; v_avg NUMERIC; v_exam NUMERIC; v_exams INT;
  v_total NUMERIC; v_status TEXT := 'in_progress';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM test_attempts WHERE student_id = p_auth AND program_id = p_program
                 AND status IN ('completed', 'timed_out')) THEN RETURN; END IF;
  SELECT coalesce(jsonb_object_agg(mi::text, best), '{}'), avg(best) INTO v_scores, v_avg
  FROM (SELECT milestone_index mi, max(percentage) best FROM test_attempts
        WHERE student_id = p_auth AND program_id = p_program AND type = 'milestone'
          AND status IN ('completed', 'timed_out') GROUP BY milestone_index) m;
  SELECT max(percentage), count(*) INTO v_exam, v_exams FROM test_attempts
  WHERE student_id = p_auth AND program_id = p_program AND type = 'final_exam' AND status IN ('completed', 'timed_out');
  SELECT * INTO s FROM program_test_settings WHERE program_id = p_program;
  IF v_avg IS NOT NULL AND v_exam IS NOT NULL THEN
    v_total := v_avg * coalesce(nullif(s.milestone_test_weight, 0), 50) / 100 + v_exam * coalesce(nullif(s.final_exam_weight, 0), 50) / 100;
    v_status := CASE WHEN v_total >= coalesce(nullif(s.pass_mark, 0), 50) THEN 'passed' ELSE 'failed' END;
  END IF;
  INSERT INTO student_program_results (student_id, program_id, milestone_scores, milestone_average,
    final_exam_score, final_exam_attempts, weighted_total, status, computed_at)
  VALUES (p_auth, p_program, v_scores, v_avg, v_exam, coalesce(v_exams, 0), v_total, v_status, now())
  ON CONFLICT (student_id, program_id) DO UPDATE SET
    milestone_scores = EXCLUDED.milestone_scores, milestone_average = EXCLUDED.milestone_average,
    final_exam_score = EXCLUDED.final_exam_score, final_exam_attempts = EXCLUDED.final_exam_attempts,
    weighted_total = EXCLUDED.weighted_total, status = EXCLUDED.status, computed_at = EXCLUDED.computed_at;
END $$;

-- ---------------------------------------------------------------------------
-- Student: start (or resume) a test
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.oral_test_start(p_program TEXT, p_type TEXT, p_milestone INT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_student UUID; v_key TEXT; s RECORD; v_cfg JSONB; v_topics TEXT[];
  v_pool INT; v_answer INT; v_id UUID; v_draw JSONB := '[]'; v_n INT := 0;
  b RECORD; q RECORD; v_end INT; v_used JSONB := '[]'; v_qs JSONB; v_kept JSONB; v_clash BOOLEAN;
  v_done INT; v_max INT;
BEGIN
  IF p_type NOT IN ('milestone', 'final_exam') THEN RAISE EXCEPTION 'Bad test type'; END IF;
  IF p_type = 'milestone' AND p_milestone IS NULL THEN RAISE EXCEPTION 'Milestone missing'; END IF;
  SELECT st.id INTO v_student FROM students st
  WHERE st.auth_user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = st.id AND e.program = p_program AND e.status = 'active')
  LIMIT 1;
  IF v_student IS NULL THEN RAISE EXCEPTION 'You are not enrolled in this program'; END IF;

  v_key := CASE WHEN p_type = 'final_exam' THEN 'final_exam' ELSE p_milestone::text END;
  SELECT * INTO s FROM program_test_settings WHERE program_id = p_program;
  IF coalesce(s.milestone_test_modes ->> v_key, 'online') <> 'oral' THEN RAISE EXCEPTION 'This test is not oral'; END IF;

  -- Resume an open attempt.
  SELECT id INTO v_id FROM oral_test_attempts
  WHERE student_id = v_student AND program_id = p_program AND type = p_type
    AND milestone_index IS NOT DISTINCT FROM (CASE WHEN p_type = 'milestone' THEN p_milestone END)
    AND status IN ('in_progress', 'submitted')
  ORDER BY started_at DESC LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  -- One go per milestone; the exam allows the retakes in the settings.
  SELECT count(*) INTO v_done FROM test_attempts
  WHERE student_id = auth.uid() AND program_id = p_program AND type = p_type
    AND (p_type = 'final_exam' OR milestone_index = p_milestone) AND status IN ('completed', 'timed_out');
  v_max := CASE WHEN p_type = 'milestone' THEN 1
                WHEN coalesce(s.allow_exam_retake, false) THEN 1 + coalesce(s.max_exam_retakes, 1) ELSE 1 END;
  IF v_done >= v_max THEN RAISE EXCEPTION 'You have already taken this test'; END IF;
  IF p_type = 'final_exam' AND v_done > 0 AND NOT EXISTS (
    SELECT 1 FROM student_program_results WHERE student_id = auth.uid() AND program_id = p_program AND status = 'failed')
  THEN RAISE EXCEPTION 'You have already taken this exam'; END IF;

  v_cfg := coalesce(s.oral_config -> v_key, '{}');
  v_topics := ARRAY(SELECT jsonb_array_elements_text(coalesce(v_cfg -> 'topics', '[]')));
  IF cardinality(v_topics) = 0 THEN v_topics := ARRAY(SELECT id FROM tajweed_topics); END IF;
  v_pool := least(greatest(coalesce((v_cfg ->> 'pool')::int, 20), 1), 40);
  v_answer := least(greatest(coalesce((v_cfg ->> 'answer')::int, 5), 1), v_pool);

  FOR b IN SELECT * FROM tajweed_bank WHERE status = 'approved' AND topic_id = ANY (v_topics) ORDER BY random() LOOP
    EXIT WHEN v_n >= v_pool;
    v_end := oral_passage_end(b.sura, b.aya);
    -- Passages never overlap.
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_used) u
               WHERE (u ->> 's')::int = b.sura AND NOT (v_end < (u ->> 'f')::int OR b.aya > (u ->> 't')::int)) THEN CONTINUE; END IF;
    -- Up to three questions in the passage, the one that picked it first,
    -- never two on the same words.
    v_qs := '[]'; v_kept := '[]';
    FOR q IN SELECT * FROM tajweed_bank x
             WHERE x.status = 'approved' AND x.topic_id = ANY (v_topics) AND x.sura = b.sura AND x.aya BETWEEN b.aya AND v_end
             ORDER BY (x.id = b.id) DESC, random() LOOP
      EXIT WHEN jsonb_array_length(v_qs) >= 3;
      SELECT EXISTS (SELECT 1 FROM jsonb_array_elements(v_kept) k
        WHERE (k ->> 'a')::int = q.aya AND NOT (q.word_to < (k ->> 'f')::int OR q.word_from > (k ->> 't')::int)) INTO v_clash;
      CONTINUE WHEN v_clash;
      v_kept := v_kept || jsonb_build_object('a', q.aya, 'f', q.word_from, 't', q.word_to);
      v_qs := v_qs || jsonb_build_object('q', jsonb_array_length(v_qs) + 1, 'bank_id', q.id, 'aya', q.aya,
        'from', q.word_from, 'to', q.word_to, 'topic', q.topic_id, 'options', oral_options(q.topic_id, q.also));
    END LOOP;
    v_n := v_n + 1;
    v_used := v_used || jsonb_build_object('s', b.sura, 'f', b.aya, 't', v_end);
    v_draw := v_draw || jsonb_build_object('n', v_n, 'sura', b.sura, 'from', b.aya, 'to', v_end, 'questions', v_qs);
  END LOOP;

  IF v_n < v_answer THEN
    RAISE EXCEPTION 'This test is not ready yet: not enough approved questions. Please tell your teacher.';
  END IF;

  INSERT INTO oral_test_attempts (student_id, auth_user_id, program_id, type, milestone_index, answer_count, draw)
  VALUES (v_student, auth.uid(), p_program, p_type, CASE WHEN p_type = 'milestone' THEN p_milestone END, v_answer, v_draw)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- ---------------------------------------------------------------------------
-- View an attempt. Students see numbers only until they open one, and the
-- right answers only after submitting; the reading mark once graded.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.oral_test_view(p_attempt UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE a RECORD; v_staff BOOLEAN; v_items JSONB := '[]'; it JSONB; v_open BOOLEAN; r RECORD; v_qs JSONB; qq JSONB;
  v_show BOOLEAN;
BEGIN
  SELECT * INTO a FROM oral_test_attempts WHERE id = p_attempt;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Not found'; END IF;
  v_staff := oral_can_grade(a.student_id);
  IF NOT v_staff AND a.auth_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  v_show := v_staff OR a.status <> 'in_progress';

  FOR it IN SELECT * FROM jsonb_array_elements(a.draw) LOOP
    v_open := (it ->> 'n')::int = ANY (a.chosen);
    IF NOT v_open AND NOT v_staff THEN
      v_items := v_items || jsonb_build_object('n', it -> 'n', 'open', false);
      CONTINUE;
    END IF;
    SELECT * INTO r FROM oral_test_readings WHERE attempt_id = a.id AND n = (it ->> 'n')::int;
    v_qs := '[]';
    FOR qq IN SELECT * FROM jsonb_array_elements(it -> 'questions') LOOP
      v_qs := v_qs || (jsonb_build_object('q', qq -> 'q', 'aya', qq -> 'aya', 'from', qq -> 'from', 'to', qq -> 'to',
        'options', (SELECT jsonb_agg(jsonb_build_object('id', t.id, 'ar', t.name_ar, 'tr', t.translit) ORDER BY o.ord)
                    FROM jsonb_array_elements_text(qq -> 'options') WITH ORDINALITY o(id, ord) JOIN tajweed_topics t ON t.id = o.id),
        'picked', coalesce(r.answers, '{}') -> (qq ->> 'q'))
        || CASE WHEN v_show THEN jsonb_build_object('answer', qq -> 'topic') ELSE '{}'::jsonb END);
    END LOOP;
    v_items := v_items || jsonb_build_object(
      'n', it -> 'n', 'open', v_open, 'sura', it -> 'sura', 'from', it -> 'from', 'to', it -> 'to',
      'ayat', (SELECT jsonb_agg(jsonb_build_object('aya', aya_number, 'text', aya_text) ORDER BY aya_number)
               FROM quran_tajweed_aya WHERE sura_number = (it ->> 'sura')::int
                 AND aya_number BETWEEN (it ->> 'from')::int AND (it ->> 'to')::int),
      'questions', v_qs,
      'audio_path', r.audio_path,
      'theory_points', CASE WHEN v_show THEN r.theory_points END,
      'reading_mark', CASE WHEN v_staff OR a.status = 'graded' THEN r.reading_mark END,
      'note', CASE WHEN v_staff OR a.status = 'graded' THEN r.note END,
      'teacher_audio_path', CASE WHEN v_staff OR a.status = 'graded' THEN r.teacher_audio_path END);
  END LOOP;

  RETURN jsonb_build_object('id', a.id, 'student_id', a.student_id, 'program_id', a.program_id, 'type', a.type,
    'milestone_index', a.milestone_index, 'answer_count', a.answer_count, 'pool', jsonb_array_length(a.draw),
    'chosen', to_jsonb(a.chosen), 'status', a.status, 'theory_score', a.theory_score,
    'reading_score', CASE WHEN v_staff OR a.status = 'graded' THEN a.reading_score END,
    'percentage', CASE WHEN v_staff OR a.status = 'graded' THEN a.percentage END,
    'note', CASE WHEN v_staff OR a.status = 'graded' THEN a.note END,
    'started_at', a.started_at, 'submitted_at', a.submitted_at, 'graded_at', a.graded_at,
    'staff', v_staff, 'items', v_items);
END $$;

-- The student's oral attempts in a program (for the Tests table).
CREATE OR REPLACE FUNCTION public.oral_test_mine(p_program TEXT)
RETURNS TABLE (id UUID, type TEXT, milestone_index INT, status TEXT, percentage NUMERIC, submitted_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT a.id, a.type, a.milestone_index, a.status,
    CASE WHEN a.status = 'graded' THEN a.percentage END, a.submitted_at
  FROM oral_test_attempts a WHERE a.auth_user_id = auth.uid() AND a.program_id = p_program
  ORDER BY a.started_at DESC
$$;

-- Internal: load the caller's own open attempt.
CREATE OR REPLACE FUNCTION public.oral_own_open(p_attempt UUID)
RETURNS public.oral_test_attempts LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE a oral_test_attempts;
BEGIN
  SELECT * INTO a FROM oral_test_attempts WHERE id = p_attempt FOR UPDATE;
  IF a.id IS NULL OR a.auth_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF a.status <> 'in_progress' THEN RAISE EXCEPTION 'This test has been submitted'; END IF;
  RETURN a;
END $$;

-- Open a number. Opening counts as choosing it.
CREATE OR REPLACE FUNCTION public.oral_test_choose(p_attempt UUID, p_n INT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE a oral_test_attempts;
BEGIN
  a := oral_own_open(p_attempt);
  IF p_n < 1 OR p_n > jsonb_array_length(a.draw) THEN RAISE EXCEPTION 'No such number'; END IF;
  IF p_n = ANY (a.chosen) THEN RETURN; END IF;
  IF cardinality(a.chosen) >= a.answer_count THEN RAISE EXCEPTION 'You have already chosen % numbers', a.answer_count; END IF;
  UPDATE oral_test_attempts SET chosen = chosen || p_n WHERE id = a.id;
END $$;

-- Save (or replace) the recording of a number. Answers are cleared when the
-- reading is redone, so the highlights cannot help a second reading.
CREATE OR REPLACE FUNCTION public.oral_test_save_reading(p_attempt UUID, p_n INT, p_path TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE a oral_test_attempts;
BEGIN
  a := oral_own_open(p_attempt);
  IF NOT p_n = ANY (a.chosen) THEN RAISE EXCEPTION 'Open this number first'; END IF;
  IF p_path IS NULL OR p_path NOT LIKE a.student_id::text || '/oral/' || a.id::text || '/%' THEN RAISE EXCEPTION 'Bad recording path'; END IF;
  IF EXISTS (SELECT 1 FROM oral_test_readings WHERE attempt_id = a.id AND n = p_n AND answers <> '{}') THEN
    RAISE EXCEPTION 'You have started the questions for this number; the reading is final';
  END IF;
  INSERT INTO oral_test_readings (attempt_id, n, audio_path) VALUES (a.id, p_n, p_path)
  ON CONFLICT (attempt_id, n) DO UPDATE SET audio_path = EXCLUDED.audio_path, updated_at = now();
END $$;

-- Answer one tajweed question.
CREATE OR REPLACE FUNCTION public.oral_test_answer(p_attempt UUID, p_n INT, p_q INT, p_topic TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE a oral_test_attempts; v_q JSONB;
BEGIN
  a := oral_own_open(p_attempt);
  IF NOT p_n = ANY (a.chosen) THEN RAISE EXCEPTION 'Open this number first'; END IF;
  IF NOT EXISTS (SELECT 1 FROM oral_test_readings WHERE attempt_id = a.id AND n = p_n AND audio_path IS NOT NULL) THEN
    RAISE EXCEPTION 'Record the reading first';
  END IF;
  SELECT qq INTO v_q FROM jsonb_array_elements(a.draw -> (p_n - 1) -> 'questions') qq WHERE (qq ->> 'q')::int = p_q;
  IF v_q IS NULL OR NOT (v_q -> 'options') ? p_topic THEN RAISE EXCEPTION 'Bad answer'; END IF;
  UPDATE oral_test_readings SET answers = answers || jsonb_build_object(p_q::text, p_topic), updated_at = now()
  WHERE attempt_id = a.id AND n = p_n;
END $$;

-- Submit: marks the tajweed questions (5 per number, shared across its
-- questions) and waits for the teacher.
CREATE OR REPLACE FUNCTION public.oral_test_submit(p_attempt UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE a oral_test_attempts; v_n INT; v_item JSONB; r RECORD; v_right INT; v_total INT; v_sum NUMERIC := 0;
BEGIN
  a := oral_own_open(p_attempt);
  IF cardinality(a.chosen) < a.answer_count THEN RAISE EXCEPTION 'Choose % numbers first', a.answer_count; END IF;
  FOREACH v_n IN ARRAY a.chosen LOOP
    v_item := a.draw -> (v_n - 1);
    SELECT * INTO r FROM oral_test_readings WHERE attempt_id = a.id AND n = v_n;
    IF r.audio_path IS NULL THEN RAISE EXCEPTION 'Number % has no recording', v_n; END IF;
    SELECT count(*), count(*) FILTER (WHERE r.answers ->> (qq ->> 'q') = qq ->> 'topic') INTO v_total, v_right
    FROM jsonb_array_elements(v_item -> 'questions') qq;
    IF (SELECT count(*) FROM jsonb_object_keys(r.answers)) < v_total THEN RAISE EXCEPTION 'Answer every question in number %', v_n; END IF;
    -- A passage with no questions gives the full 5 for theory.
    UPDATE oral_test_readings SET theory_points = CASE WHEN v_total = 0 THEN 5 ELSE round(5.0 * v_right / v_total, 2) END
    WHERE attempt_id = a.id AND n = v_n;
    v_sum := v_sum + CASE WHEN v_total = 0 THEN 5 ELSE round(5.0 * v_right / v_total, 2) END;
  END LOOP;
  UPDATE oral_test_attempts SET status = 'submitted', submitted_at = now(), theory_score = v_sum WHERE id = a.id;
  RETURN oral_test_view(a.id);
END $$;

-- ---------------------------------------------------------------------------
-- Teacher: mark a reading, then send the result
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.oral_test_grade_reading(p_attempt UUID, p_n INT, p_mark NUMERIC, p_note TEXT, p_teacher_audio TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE a RECORD;
BEGIN
  SELECT * INTO a FROM oral_test_attempts WHERE id = p_attempt;
  IF a.id IS NULL OR NOT oral_can_grade(a.student_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF a.status <> 'submitted' THEN RAISE EXCEPTION 'This test is not waiting for marks'; END IF;
  IF p_mark IS NULL OR p_mark < 0 OR p_mark > 5 THEN RAISE EXCEPTION 'Mark must be 0 to 5'; END IF;
  IF p_teacher_audio IS NOT NULL AND p_teacher_audio NOT LIKE a.student_id::text || '/oral/' || a.id::text || '/%' THEN
    RAISE EXCEPTION 'Bad recording path';
  END IF;
  UPDATE oral_test_readings SET reading_mark = p_mark, note = nullif(btrim(coalesce(p_note, '')), ''),
    teacher_audio_path = coalesce(p_teacher_audio, teacher_audio_path), updated_at = now()
  WHERE attempt_id = a.id AND n = p_n AND n = ANY (a.chosen);
  IF NOT FOUND THEN RAISE EXCEPTION 'No such reading'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.oral_test_finish(p_attempt UUID, p_note TEXT DEFAULT NULL)
RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE a RECORD; v_read NUMERIC; v_theory NUMERIC; v_max INT; v_pct NUMERIC; v_rubric JSONB; v_ta UUID; v_names TEXT[];
BEGIN
  SELECT * INTO a FROM oral_test_attempts WHERE id = p_attempt FOR UPDATE;
  IF a.id IS NULL OR NOT oral_can_grade(a.student_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF a.status <> 'submitted' THEN RAISE EXCEPTION 'This test is not waiting for marks'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(a.chosen) c LEFT JOIN oral_test_readings r ON r.attempt_id = a.id AND r.n = c
             WHERE r.reading_mark IS NULL) THEN RAISE EXCEPTION 'Mark every reading first'; END IF;

  SELECT sum(reading_mark), sum(theory_points) INTO v_read, v_theory
  FROM oral_test_readings WHERE attempt_id = a.id AND n = ANY (a.chosen);
  v_max := a.answer_count * 10;
  v_pct := round((v_read + v_theory) * 100.0 / v_max, 1);

  -- Same shape as the old rubric so the student's breakdown shows it.
  SELECT jsonb_agg(item ORDER BY ord) INTO v_rubric FROM (
    SELECT c.ord * 2 AS ord, jsonb_build_object('source', 'bank', 'text', format('No. %s · %s:%s%s reading', c.n, (a.draw -> (c.n - 1) ->> 'sura'),
             (a.draw -> (c.n - 1) ->> 'from'), CASE WHEN (a.draw -> (c.n - 1) ->> 'to') <> (a.draw -> (c.n - 1) ->> 'from') THEN '–' || (a.draw -> (c.n - 1) ->> 'to') ELSE '' END),
           'score', r.reading_mark, 'max', 5, 'weight', 1, 'notes', r.note) AS item
    FROM unnest(a.chosen) WITH ORDINALITY c(n, ord) JOIN oral_test_readings r ON r.attempt_id = a.id AND r.n = c.n
    UNION ALL
    SELECT c.ord * 2 + 1, jsonb_build_object('source', 'bank', 'text', format('No. %s · tajweed questions', c.n),
           'score', r.theory_points, 'max', 5, 'weight', 1)
    FROM unnest(a.chosen) WITH ORDINALITY c(n, ord) JOIN oral_test_readings r ON r.attempt_id = a.id AND r.n = c.n
  ) x;

  INSERT INTO test_attempts (student_id, program_id, type, milestone_index, score, total_questions, percentage,
    answers, status, started_at, completed_at, is_oral, graded_by, oral_notes)
  VALUES (a.auth_user_id, a.program_id, a.type, a.milestone_index, round(v_read + v_theory)::int, v_max, v_pct,
    jsonb_build_object('rubric', v_rubric, 'oral_test_attempt_id', a.id), 'completed', a.started_at, now(), true, auth.uid(),
    nullif(btrim(coalesce(p_note, '')), ''))
  RETURNING id INTO v_ta;

  UPDATE oral_test_attempts SET status = 'graded', graded_at = now(), graded_by = auth.uid(), reading_score = v_read,
    percentage = v_pct, note = nullif(btrim(coalesce(p_note, '')), ''), test_attempt_id = v_ta
  WHERE id = a.id;

  PERFORM recalc_program_results(a.auth_user_id, a.program_id);
  RETURN v_pct;
END $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.tajweed_bank_counts() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tajweed_bank_review(UUID[], TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.oral_passage_end(INT, INT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.oral_options(TEXT, TEXT[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.oral_can_grade(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.recalc_program_results(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.oral_own_open(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.oral_test_start(TEXT, TEXT, INT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.oral_test_view(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.oral_test_mine(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.oral_test_choose(UUID, INT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.oral_test_save_reading(UUID, INT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.oral_test_answer(UUID, INT, INT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.oral_test_submit(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.oral_test_grade_reading(UUID, INT, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.oral_test_finish(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tajweed_bank_counts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.tajweed_bank_review(UUID[], TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.oral_can_grade(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.oral_test_start(TEXT, TEXT, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.oral_test_view(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.oral_test_mine(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.oral_test_choose(UUID, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.oral_test_save_reading(UUID, INT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.oral_test_answer(UUID, INT, INT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.oral_test_submit(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.oral_test_grade_reading(UUID, INT, NUMERIC, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.oral_test_finish(UUID, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. EASI milestone tests are written.
-- ---------------------------------------------------------------------------
UPDATE public.program_test_settings SET milestone_test_modes = '{}'::jsonb WHERE program_id = 'essentials';
