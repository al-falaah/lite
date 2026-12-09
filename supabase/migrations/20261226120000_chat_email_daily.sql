-- Chat emails: at most one email a day per person per conversation, so a
-- back-and-forth does not set off an email for every reply. The in-app unread
-- count still updates every time.
CREATE OR REPLACE FUNCTION public.chat_email_due(t public.chat_threads, p_side TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = public
AS $$
  SELECT coalesce(CASE p_side WHEN 'student' THEN t.student_emailed_at ELSE t.teacher_emailed_at END, '-infinity') < now() - interval '24 hours'
    AND EXISTS (
      SELECT 1 FROM chat_messages m
      WHERE m.student_id = t.student_id AND m.teacher_id = t.teacher_id AND m.deleted_at IS NULL
        AND m.sender <> p_side
        AND m.created_at < now() - interval '15 minutes'
        AND m.created_at > CASE p_side WHEN 'student' THEN t.student_read_at ELSE t.teacher_read_at END
        AND m.created_at > coalesce(CASE p_side WHEN 'student' THEN t.student_emailed_at ELSE t.teacher_emailed_at END, '-infinity'))
$$;
REVOKE ALL ON FUNCTION public.chat_email_due(public.chat_threads, TEXT) FROM PUBLIC, anon, authenticated;
