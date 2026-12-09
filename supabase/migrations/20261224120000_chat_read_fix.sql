-- A new conversation began with both sides' read time set to now(), the
-- same instant as its first message. So the first message showed "Seen" at
-- once and was never counted unread or emailed. A side that has not opened
-- the conversation has read nothing.

ALTER TABLE public.chat_threads
  ALTER COLUMN student_read_at SET DEFAULT 'epoch',
  ALTER COLUMN teacher_read_at SET DEFAULT 'epoch';

-- Repair conversations hit by this: the receiver's read time is still the
-- instant of the conversation's first message (they have not opened it since).
UPDATE public.chat_threads t SET student_read_at = 'epoch'
WHERE EXISTS (
  SELECT 1 FROM (SELECT m.sender, m.created_at FROM public.chat_messages m
                 WHERE m.student_id = t.student_id AND m.teacher_id = t.teacher_id
                 ORDER BY m.created_at LIMIT 1) f
  WHERE f.sender = 'teacher' AND f.created_at = t.student_read_at);

UPDATE public.chat_threads t SET teacher_read_at = 'epoch'
WHERE EXISTS (
  SELECT 1 FROM (SELECT m.sender, m.created_at FROM public.chat_messages m
                 WHERE m.student_id = t.student_id AND m.teacher_id = t.teacher_id
                 ORDER BY m.created_at LIMIT 1) f
  WHERE f.sender = 'student' AND f.created_at = t.teacher_read_at);
