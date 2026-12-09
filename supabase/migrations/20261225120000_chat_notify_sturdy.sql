-- Chat emails: a failed send is retried, and the cron call waits long enough.

-- Return the conversation so a failed send can be handed back.
DROP FUNCTION IF EXISTS public.claim_chat_notifications();
CREATE FUNCTION public.claim_chat_notifications()
RETURNS TABLE (student_id UUID, teacher_id UUID, recipient TEXT, to_email TEXT, to_name TEXT, from_name TEXT)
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
  SELECT m.student_id, m.teacher_id, v.r,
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

-- A send failed: clear the mark so the next run tries again.
CREATE OR REPLACE FUNCTION public.unclaim_chat_notification(p_student UUID, p_teacher UUID, p_recipient TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$
  UPDATE chat_threads SET
    student_emailed_at = CASE WHEN p_recipient = 'student' THEN NULL ELSE student_emailed_at END,
    teacher_emailed_at = CASE WHEN p_recipient = 'teacher' THEN NULL ELSE teacher_emailed_at END
  WHERE student_id = p_student AND teacher_id = p_teacher;
$$;
REVOKE ALL ON FUNCTION public.unclaim_chat_notification(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unclaim_chat_notification(UUID, UUID, TEXT) TO service_role;

-- Every 5 minutes, waiting up to 30 seconds for the sends.
DO $$ BEGIN
  PERFORM cron.unschedule('chat-notify');
EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('chat-notify', '*/5 * * * *', $cron$
  SELECT net.http_post(
    url := 'https://rkcdamqaptapsrhejdzm.supabase.co/functions/v1/chat-notify',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  )
$cron$);
