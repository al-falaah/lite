import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

// Student-teacher chat. Reading uses the chat_messages table (row security
// limits it to the caller's own conversations); writing goes through RPCs.

export const pairKey = (t) => `${t.student_id}:${t.teacher_id}`;

export async function loadThreads() {
  const { data, error } = await supabase.rpc('my_chat_threads');
  if (error) throw error;
  return data || [];
}

export async function loadMessages(studentId, teacherId) {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('id, student_id, teacher_id, sender, body, created_at, deleted_at')
    .eq('student_id', studentId)
    .eq('teacher_id', teacherId)
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) throw error;
  return (data || []).reverse();
}

export async function sendMessage(studentId, teacherId, body) {
  const { data, error } = await supabase.rpc('send_chat_message', { p_student: studentId, p_teacher: teacherId, p_body: body });
  if (error) throw error;
  return data;
}

export const markRead = (studentId, teacherId) =>
  supabase.rpc('mark_chat_read', { p_student: studentId, p_teacher: teacherId });

export async function deleteMessage(id) {
  const { error } = await supabase.rpc('delete_chat_message', { p_id: id });
  if (error) throw error;
}

/** Calls onChange(row, eventType) for new or changed messages the user can see. */
export function subscribeMessages(onChange) {
  const channel = supabase
    .channel(`chat-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_messages' }, (p) => onChange(p.new, p.eventType))
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

/** Unread messages across all of the user's conversations, kept live. */
export function useChatUnread(enabled = true) {
  const [count, setCount] = useState(0);
  const refresh = useCallback(() => {
    if (!enabled) return;
    loadThreads().then((ts) => setCount(ts.reduce((n, t) => n + (t.unread || 0), 0))).catch(() => {});
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return undefined;
    refresh();
    const stop = subscribeMessages(() => refresh());
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => { stop(); window.removeEventListener('focus', onFocus); };
  }, [enabled, refresh]);
  return { count, refresh };
}
