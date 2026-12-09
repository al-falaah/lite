import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, Send } from 'lucide-react';
import { PROGRAMS } from '../../config/programs';
import useBackClose from '../../hooks/useBackClose';
import { deleteMessage, loadMessages, loadThreads, markRead, pairKey, sendMessage, subscribeMessages } from '../../services/chat';

// Chat between a student and their teacher. Conversation list on the left,
// the open conversation on the right; on a phone, one at a time.
// side: 'teacher' | 'student'. openStudentId: open this student's chat first.

const short = (p) => PROGRAMS[p]?.shortName || p;
const initials = (n = '') => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const time = (s) => new Date(s).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' });
const dayLabel = (s) => {
  const d = new Date(s);
  const today = new Date();
  const yest = new Date(); yest.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
};
const listTime = (s) => {
  if (!s) return '';
  const d = new Date(s);
  const days = (Date.now() - d) / 86400000;
  if (d.toDateString() === new Date().toDateString()) return time(s);
  if (days < 6) return d.toLocaleDateString('en-NZ', { weekday: 'short' });
  return d.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' });
};
const DELETE_MS = 5 * 60 * 1000;

// phoneFull: on a phone the open conversation covers the whole screen
// (tab bar included) and the back gesture returns to the list.
export default function ChatView({ side, openStudentId = null, onRead, phoneFull = false, onThreadChange, className = 'h-[calc(100vh-11rem)] min-h-[420px]' }) {
  const [threads, setThreads] = useState(null);
  const [openKey, setOpenKey] = useState(null);
  const [q, setQ] = useState('');

  const refresh = useCallback(async () => {
    try {
      const ts = await loadThreads();
      setThreads(ts);
      return ts;
    } catch (e) {
      console.error(e);
      toast.error('Could not load messages');
      setThreads([]);
      return [];
    }
  }, []);

  useEffect(() => {
    refresh().then((ts) => {
      const wanted = openStudentId && ts.find((t) => t.student_id === openStudentId);
      // Open the asked-for chat; otherwise the latest one (on a phone, only
      // when there is just one, so the list shows first).
      if (wanted) setOpenKey(pairKey(wanted));
      else if (ts.length === 1 || (ts.length && window.innerWidth >= 1024)) setOpenKey(pairKey(ts[0]));
    });
  }, [refresh, openStudentId]);

  useEffect(() => subscribeMessages(() => refresh()), [refresh]);

  const open = threads?.find((t) => pairKey(t) === openKey) || null;
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && !window.matchMedia('(min-width: 768px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const on = () => setPhone(!mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const full = phoneFull && phone && !!open;
  useBackClose(full, () => setOpenKey(null));
  useEffect(() => { onThreadChange?.(full); }, [full, onThreadChange]);
  useEffect(() => () => onThreadChange?.(false), [onThreadChange]);
  const shown = (threads || []).filter((t) => !q.trim() || t.other_name?.toLowerCase().includes(q.trim().toLowerCase()));
  const who = side === 'teacher' ? 'students' : 'teachers';

  return (
    <div className={`flex overflow-hidden rounded-lg border border-gray-200 bg-white text-sm ${className}`}>
      <aside className={`${open ? 'hidden lg:flex' : 'flex'} w-full shrink-0 flex-col border-r border-gray-200 lg:w-72`}>
        {side === 'teacher' && (threads?.length || 0) > 5 && (
          <div className="border-b border-gray-100 p-3">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students" className="w-full rounded-md border border-gray-300 px-3 py-1.5 focus:border-wine-600 focus:outline-none" />
          </div>
        )}
        <ul className="flex-1 overflow-y-auto">
          {threads === null && <li className="px-4 py-6 text-gray-500">Loading…</li>}
          {threads?.length === 0 && <li className="px-4 py-6 text-gray-500">No {who} to chat with yet. Chats open once you are assigned.</li>}
          {shown.map((t) => {
            const on = pairKey(t) === openKey;
            const mine = t.last_sender === side;
            return (
              <li key={pairKey(t)}>
                <button onClick={() => setOpenKey(pairKey(t))}
                  className={`flex w-full gap-3 px-3 py-3 text-left ${on ? 'border-l-2 border-wine-700 bg-wine-50/60' : 'border-l-2 border-transparent hover:bg-gray-50'}`}>
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${on ? 'bg-wine-700 text-white' : 'bg-gray-200 text-gray-700'}`}>{initials(t.other_name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={`truncate ${t.unread ? 'font-semibold' : 'font-medium'}`}>{t.other_name}</span>
                      <span className="shrink-0 text-xs text-gray-400">{listTime(t.last_message_at)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className={`truncate ${t.unread ? 'font-medium text-gray-800' : 'text-gray-500'}`}>
                        {t.last_body ? `${mine ? 'You: ' : ''}${t.last_body}` : (t.programs || []).map(short).join(', ')}
                      </span>
                      {t.unread > 0 && <span className="shrink-0 rounded-full bg-wine-700 px-1.5 text-[11px] font-semibold text-white">{t.unread}</span>}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      {open ? (
        <Conversation key={openKey} thread={open} side={side} full={full} onBack={() => setOpenKey(null)}
          onChanged={refresh} onRead={() => { refresh(); onRead?.(); }} />
      ) : (
        <div className="hidden flex-1 items-center justify-center text-gray-400 lg:flex">Choose a conversation</div>
      )}
    </div>
  );
}

function Conversation({ thread, side, full, onBack, onChanged, onRead }) {
  const [messages, setMessages] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [, tick] = useState(0);
  const endRef = useRef(null);
  const { student_id: sid, teacher_id: tid } = thread;

  useEffect(() => {
    let live = true;
    loadMessages(sid, tid)
      .then((m) => { if (live) setMessages(m); })
      .catch(() => { if (live) { setMessages([]); toast.error('Could not load this conversation'); } });
    markRead(sid, tid).then(() => onRead());
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid, tid]);

  // New and deleted messages arrive live.
  useEffect(() => subscribeMessages((row) => {
    if (!row || row.student_id !== sid || row.teacher_id !== tid) return;
    setMessages((ms) => {
      if (!ms) return ms;
      const i = ms.findIndex((m) => m.id === row.id);
      if (i >= 0) { const next = ms.slice(); next[i] = row; return next; }
      return [...ms, row];
    });
    if (row.sender !== side && document.visibilityState === 'visible') markRead(sid, tid).then(() => onRead());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [sid, tid, side]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages?.length]);
  // Re-render each minute so "Delete" disappears after 5 minutes.
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60000); return () => clearInterval(t); }, []);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const m = await sendMessage(sid, tid, body);
      setMessages((ms) => (ms?.some((x) => x.id === m.id) ? ms : [...(ms || []), m]));
      setText('');
      onChanged();
    } catch (e) {
      toast.error(e.message || 'Could not send');
    } finally {
      setSending(false);
    }
  };

  const remove = async (id) => {
    try {
      await deleteMessage(id);
      setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, deleted_at: new Date().toISOString() } : m)));
      onChanged();
    } catch (e) {
      toast.error(e.message || 'Could not delete');
    }
  };

  const lastMineId = useMemo(() => [...(messages || [])].reverse().find((m) => m.sender === side && !m.deleted_at)?.id, [messages, side]);
  const seen = (m) => thread.other_read_at && new Date(thread.other_read_at) >= new Date(m.created_at);

  let lastDay = '';
  return (
    <section className={full ? 'fixed inset-x-0 top-0 z-50 flex h-[100dvh] flex-col bg-white' : 'flex min-w-0 flex-1 flex-col'}
      style={full ? { paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' } : undefined}>
      <header className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
        <button onClick={onBack} className="-ml-1 rounded p-1 text-gray-500 hover:bg-gray-100 lg:hidden" aria-label="Back to conversations"><ArrowLeft className={full ? 'h-5 w-5' : 'h-4 w-4'} /></button>
        <div className="min-w-0">
          <p className="truncate font-semibold">{thread.other_name}</p>
          <p className="text-xs text-gray-500">{side === 'student' ? 'Your teacher · ' : ''}{(thread.programs || []).map(short).join(', ')}</p>
        </div>
      </header>

      <div className="flex-1 space-y-2 overflow-y-auto bg-gray-50 px-4 py-4">
        {messages === null && <p className="text-center text-gray-400">Loading…</p>}
        {messages?.length === 0 && (
          <p className="mx-auto max-w-xs pt-8 text-center text-gray-500">
            No messages yet. {side === 'teacher' ? 'Messages are seen by you, the student and the director.' : 'Write to your teacher here. The director can also see this chat.'}
          </p>
        )}
        {messages?.map((m) => {
          const d = dayLabel(m.created_at);
          const showDay = d !== lastDay;
          lastDay = d;
          const mine = m.sender === side;
          const canDelete = mine && !m.deleted_at && Date.now() - new Date(m.created_at) < DELETE_MS;
          return (
            <div key={m.id}>
              {showDay && <p className="py-2 text-center text-xs text-gray-400">{d}</p>}
              <div className={`group flex items-end gap-2 ${mine ? 'justify-end' : ''}`}>
                {canDelete && (
                  <button onClick={() => remove(m.id)} className="mb-1 text-xs text-gray-400 opacity-0 hover:text-red-700 focus:opacity-100 group-hover:opacity-100">Delete</button>
                )}
                <div className={`max-w-[78%] rounded-2xl px-3.5 py-2 ${mine ? 'rounded-br-sm bg-wine-700 text-white' : 'rounded-bl-sm border border-gray-200 bg-white'}`}>
                  {m.deleted_at
                    ? <span className={`italic ${mine ? 'text-white/70' : 'text-gray-400'}`}>Message deleted</span>
                    : <span className="whitespace-pre-wrap break-words">{m.body}</span>}
                  <span className={`mt-0.5 block text-[10px] ${mine ? 'text-right text-white/70' : 'text-gray-400'}`}>
                    {time(m.created_at)}{m.id === lastMineId ? (seen(m) ? ' · Seen' : ' · Sent') : ''}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {thread.active ? (
        <footer className="flex items-end gap-2 border-t border-gray-200 p-3">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
            rows={Math.min(5, Math.max(1, text.split('\n').length))}
            maxLength={4000}
            placeholder="Write a message"
            className="flex-1 resize-none rounded-lg border border-gray-300 px-3 py-2 focus:border-wine-600 focus:outline-none focus:ring-2 focus:ring-wine-600/20"
          />
          <button onClick={send} disabled={sending || !text.trim()} className="inline-flex items-center gap-1.5 rounded-lg bg-wine-700 px-4 py-2 font-medium text-white hover:bg-wine-800 disabled:opacity-50">
            <Send className="h-3.5 w-3.5" /> Send
          </button>
        </footer>
      ) : (
        <p className="border-t border-gray-200 px-4 py-3 text-xs text-gray-500">This {side === 'teacher' ? 'student is' : 'teacher is'} no longer assigned, so the chat is read-only.</p>
      )}
    </section>
  );
}
