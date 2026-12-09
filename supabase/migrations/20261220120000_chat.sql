-- Chat between a student and their teacher (replaces the "email teacher /
-- email student" form). One conversation per student-teacher pair.
--
-- Reading: the student, the teacher and directors (safeguarding).
-- Writing: only through send_chat_message(), and only while the pair has an
-- active assignment. Unread messages are emailed once (chat-notify, run by
-- pg_cron every 5 minutes): a link only, never the text.

CREATE TABLE IF NOT EXISTS public.chat_threads (
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  last_message_at TIMESTAMPTZ,
  student_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  teacher_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  student_emailed_at TIMESTAMPTZ,
  teacher_emailed_at TIMESTAMPTZ,
  PRIMARY KEY (student_id, teacher_id)
);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL,
  teacher_id UUID NOT NULL,
  sender TEXT NOT NULL CHECK (sender IN ('student', 'teacher')),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  FOREIGN KEY (student_id, teacher_id) REFERENCES public.chat_threads(student_id, teacher_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS chat_messages_thread_idx ON public.chat_messages (student_id, teacher_id, created_at);

CREATE OR REPLACE FUNCTION public.is_director()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT coalesce((SELECT role = 'director' FROM profiles WHERE id = auth.uid()), false) $$;
REVOKE ALL ON FUNCTION public.is_director() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_director() TO authenticated;

ALTER TABLE public.chat_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Chat threads: own or director" ON public.chat_threads;
CREATE POLICY "Chat threads: own or director" ON public.chat_threads FOR SELECT TO authenticated
  USING (student_id IN (SELECT public.my_student_ids()) OR teacher_id IN (SELECT public.my_teacher_ids()) OR public.is_director());

DROP POLICY IF EXISTS "Chat messages: own or director" ON public.chat_messages;
CREATE POLICY "Chat messages: own or director" ON public.chat_messages FOR SELECT TO authenticated
  USING (student_id IN (SELECT public.my_student_ids()) OR teacher_id IN (SELECT public.my_teacher_ids()) OR public.is_director());

REVOKE INSERT, UPDATE, DELETE ON public.chat_threads, public.chat_messages FROM anon, authenticated;

-- Live updates in the app.
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Which side of the pair the caller is on, or null.
CREATE OR REPLACE FUNCTION public.chat_side(p_student UUID, p_teacher UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT CASE
    WHEN p_student IN (SELECT public.my_student_ids()) THEN 'student'
    WHEN p_teacher IN (SELECT public.my_teacher_ids()) THEN 'teacher'
  END
$$;
REVOKE ALL ON FUNCTION public.chat_side(UUID, UUID) FROM PUBLIC, anon;

-- Conversations for the signed-in student or teacher: one per current
-- assignment, plus older ones that have messages.
CREATE OR REPLACE FUNCTION public.my_chat_threads()
RETURNS TABLE (student_id UUID, teacher_id UUID, other_name TEXT, programs TEXT[], active BOOLEAN,
               last_message_at TIMESTAMPTZ, last_body TEXT, last_sender TEXT, unread INT, other_read_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH pairs AS (
    SELECT a.student_id, a.teacher_id, array_agg(DISTINCT a.program) AS programs, bool_or(a.status = 'assigned') AS active
    FROM teacher_student_assignments a
    WHERE (a.student_id IN (SELECT public.my_student_ids()) OR a.teacher_id IN (SELECT public.my_teacher_ids()))
      AND (a.status = 'assigned' OR EXISTS (SELECT 1 FROM chat_threads t WHERE t.student_id = a.student_id AND t.teacher_id = a.teacher_id))
    GROUP BY a.student_id, a.teacher_id
  )
  SELECT p.student_id, p.teacher_id,
    CASE WHEN p.student_id IN (SELECT public.my_student_ids()) THEN te.full_name ELSE st.full_name END,
    p.programs, p.active, t.last_message_at, lm.body, lm.sender,
    (SELECT count(*)::int FROM chat_messages m
      WHERE m.student_id = p.student_id AND m.teacher_id = p.teacher_id AND m.deleted_at IS NULL
        AND CASE WHEN p.student_id IN (SELECT public.my_student_ids())
                 THEN m.sender = 'teacher' AND m.created_at > coalesce(t.student_read_at, '-infinity')
                 ELSE m.sender = 'student' AND m.created_at > coalesce(t.teacher_read_at, '-infinity') END),
    CASE WHEN p.student_id IN (SELECT public.my_student_ids()) THEN t.teacher_read_at ELSE t.student_read_at END
  FROM pairs p
  JOIN students st ON st.id = p.student_id
  JOIN teachers te ON te.id = p.teacher_id
  LEFT JOIN chat_threads t ON t.student_id = p.student_id AND t.teacher_id = p.teacher_id
  LEFT JOIN LATERAL (
    SELECT CASE WHEN m.deleted_at IS NULL THEN m.body ELSE 'Message deleted' END AS body, m.sender
    FROM chat_messages m WHERE m.student_id = p.student_id AND m.teacher_id = p.teacher_id
    ORDER BY m.created_at DESC LIMIT 1
  ) lm ON true
  ORDER BY t.last_message_at DESC NULLS LAST, 3
$$;
REVOKE ALL ON FUNCTION public.my_chat_threads() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_chat_threads() TO authenticated;

CREATE OR REPLACE FUNCTION public.send_chat_message(p_student UUID, p_teacher UUID, p_body TEXT)
RETURNS public.chat_messages LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_side TEXT := public.chat_side(p_student, p_teacher);
  v_body TEXT := btrim(coalesce(p_body, ''));
  v_msg chat_messages;
BEGIN
  IF v_side IS NULL THEN
    RAISE EXCEPTION 'Not your conversation' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM teacher_student_assignments
                 WHERE student_id = p_student AND teacher_id = p_teacher AND status = 'assigned') THEN
    RAISE EXCEPTION 'This student and teacher are no longer assigned' USING ERRCODE = '42501';
  END IF;
  IF v_body = '' OR char_length(v_body) > 4000 THEN
    RAISE EXCEPTION 'A message must be 1 to 4000 characters' USING ERRCODE = '22023';
  END IF;
  -- Slow down floods: at most 30 messages a minute from one side.
  IF (SELECT count(*) FROM chat_messages WHERE student_id = p_student AND teacher_id = p_teacher
        AND sender = v_side AND created_at > now() - interval '1 minute') >= 30 THEN
    RAISE EXCEPTION 'Too many messages. Wait a moment.' USING ERRCODE = '54000';
  END IF;

  INSERT INTO chat_threads (student_id, teacher_id) VALUES (p_student, p_teacher) ON CONFLICT DO NOTHING;
  INSERT INTO chat_messages (student_id, teacher_id, sender, body)
  VALUES (p_student, p_teacher, v_side, v_body) RETURNING * INTO v_msg;
  UPDATE chat_threads SET last_message_at = v_msg.created_at,
    student_read_at = CASE WHEN v_side = 'student' THEN v_msg.created_at ELSE student_read_at END,
    teacher_read_at = CASE WHEN v_side = 'teacher' THEN v_msg.created_at ELSE teacher_read_at END
  WHERE student_id = p_student AND teacher_id = p_teacher;
  RETURN v_msg;
END;
$$;
REVOKE ALL ON FUNCTION public.send_chat_message(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_chat_message(UUID, UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_chat_read(p_student UUID, p_teacher UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_side TEXT := public.chat_side(p_student, p_teacher);
BEGIN
  IF v_side = 'student' THEN
    UPDATE chat_threads SET student_read_at = now() WHERE student_id = p_student AND teacher_id = p_teacher;
  ELSIF v_side = 'teacher' THEN
    UPDATE chat_threads SET teacher_read_at = now() WHERE student_id = p_student AND teacher_id = p_teacher;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_chat_read(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_chat_read(UUID, UUID) TO authenticated;

-- The sender may delete their own message within 5 minutes.
CREATE OR REPLACE FUNCTION public.delete_chat_message(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_msg chat_messages;
BEGIN
  SELECT * INTO v_msg FROM chat_messages WHERE id = p_id;
  IF NOT FOUND OR public.chat_side(v_msg.student_id, v_msg.teacher_id) IS DISTINCT FROM v_msg.sender THEN
    RAISE EXCEPTION 'Not your message' USING ERRCODE = '42501';
  END IF;
  IF v_msg.created_at < now() - interval '5 minutes' THEN
    RAISE EXCEPTION 'Messages can be deleted only in the first 5 minutes' USING ERRCODE = '22023';
  END IF;
  UPDATE chat_messages SET deleted_at = now(), body = '-' WHERE id = p_id;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_chat_message(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_chat_message(UUID) TO authenticated;

-- Conversations where someone has had an unread message for 15 minutes and
-- has not been emailed about it (or not in the last hour). Marks them as
-- emailed and returns who to tell. Service role only (chat-notify).
-- Is this side of the conversation due an email?
CREATE OR REPLACE FUNCTION public.chat_email_due(t public.chat_threads, p_side TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = public
AS $$
  SELECT coalesce(CASE p_side WHEN 'student' THEN t.student_emailed_at ELSE t.teacher_emailed_at END, '-infinity') < now() - interval '1 hour'
    AND EXISTS (
      SELECT 1 FROM chat_messages m
      WHERE m.student_id = t.student_id AND m.teacher_id = t.teacher_id AND m.deleted_at IS NULL
        AND m.sender <> p_side
        AND m.created_at < now() - interval '15 minutes'
        AND m.created_at > CASE p_side WHEN 'student' THEN t.student_read_at ELSE t.teacher_read_at END
        AND m.created_at > coalesce(CASE p_side WHEN 'student' THEN t.student_emailed_at ELSE t.teacher_emailed_at END, '-infinity'))
$$;
REVOKE ALL ON FUNCTION public.chat_email_due(public.chat_threads, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_chat_notifications()
RETURNS TABLE (recipient TEXT, to_email TEXT, to_name TEXT, from_name TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT t.student_id, t.teacher_id, public.chat_email_due(t, 'student') AS s_due, public.chat_email_due(t, 'teacher') AS t_due
    FROM chat_threads t
  ), marked AS (
    UPDATE chat_threads t SET
      student_emailed_at = CASE WHEN d.s_due THEN now() ELSE t.student_emailed_at END,
      teacher_emailed_at = CASE WHEN d.t_due THEN now() ELSE t.teacher_emailed_at END
    FROM due d
    WHERE t.student_id = d.student_id AND t.teacher_id = d.teacher_id AND (d.s_due OR d.t_due)
    RETURNING d.student_id, d.teacher_id, d.s_due, d.t_due
  )
  SELECT v.r,
    CASE v.r WHEN 'student' THEN s.email ELSE te.email END,
    CASE v.r WHEN 'student' THEN s.full_name ELSE te.full_name END,
    CASE v.r WHEN 'student' THEN te.full_name ELSE s.full_name END
  FROM marked m
  CROSS JOIN LATERAL (VALUES ('student', m.s_due), ('teacher', m.t_due)) AS v(r, due)
  JOIN students s ON s.id = m.student_id
  JOIN teachers te ON te.id = m.teacher_id
  WHERE v.due;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_chat_notifications() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_chat_notifications() TO service_role;

-- Every 5 minutes. chat-notify only sends what claim_chat_notifications()
-- hands it, so calling it needs no key.
DO $$ BEGIN
  PERFORM cron.unschedule('chat-notify');
EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('chat-notify', '*/5 * * * *', $cron$
  SELECT net.http_post(
    url := 'https://rkcdamqaptapsrhejdzm.supabase.co/functions/v1/chat-notify',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := '{}'::jsonb
  )
$cron$);
