import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PROGRAMS } from '../../../config/programs';
import { loadClassBlocks } from '../../../services/classCalendar';
import PhoneScreen, { Caption } from '../../student/phone/PhoneScreen';

const DAY = 86400000;
const mondayOf = (d) => { const m = new Date(d); m.setHours(0, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return m; };
const short = (p) => PROGRAMS[p]?.shortName || p;
const joinUrl = (l) => (l && !/^https?:\/\//.test(l) ? `https://${l}` : l);

/** Phone calendar: a week strip and the week's classes, day by day. */
export default function TeacherWeek({ onBack }) {
  const [monday, setMonday] = useState(() => mondayOf(new Date()));
  const [blocks, setBlocks] = useState(null);
  const [day, setDay] = useState(() => new Date().toDateString());

  const load = useCallback(async () => {
    setBlocks(null);
    try { setBlocks(await loadClassBlocks(monday, new Date(monday.getTime() + 7 * DAY))); } catch (e) {
      console.error(e); toast.error('Could not load classes'); setBlocks([]);
    }
  }, [monday]);
  useEffect(() => { load(); }, [load]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getTime() + i * DAY + 3 * 3600000); d.setHours(0, 0, 0, 0);
    return { d, list: (blocks || []).filter((b) => b.start.toDateString() === d.toDateString()) };
  }), [monday, blocks]);
  const move = (n) => setMonday((m) => mondayOf(new Date(m.getTime() + n * 7 * DAY + 3 * 3600000)));
  const todayKey = new Date().toDateString();
  const isThisWeek = mondayOf(new Date()).getTime() === monday.getTime();

  const scrollTo = (d) => {
    setDay(d.toDateString());
    document.getElementById(`day-${d.toDateString()}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <PhoneScreen title="My week" onBack={onBack}
      action={!isThisWeek && <button onClick={() => setMonday(mondayOf(new Date()))} className="px-3 py-2 text-sm font-medium text-[var(--mq-accent)]">Today</button>}>
      <div className="sticky top-0 z-10 border-b border-[var(--mq-rule)] bg-white">
        <div className="flex items-center justify-between px-2 pt-2 text-sm">
          <button onClick={() => move(-1)} aria-label="Previous week" className="rounded p-2 text-[var(--mq-ink-soft)]"><ChevronLeft className="h-4 w-4" /></button>
          <span className="font-medium">{monday.toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' })}</span>
          <button onClick={() => move(1)} aria-label="Next week" className="rounded p-2 text-[var(--mq-ink-soft)]"><ChevronRight className="h-4 w-4" /></button>
        </div>
        <div className="flex justify-between px-3 pb-2 text-center text-xs">
          {days.map(({ d, list }) => {
            const today = d.toDateString() === todayKey;
            const on = d.toDateString() === day;
            return (
              <button key={d.toISOString()} onClick={() => scrollTo(d)} className="w-10">
                <div className="text-[var(--mq-ink-faint)]">{d.toLocaleDateString('en-NZ', { weekday: 'narrow' })}</div>
                <div className={`mx-auto mt-1 flex h-8 w-8 items-center justify-center rounded-full text-sm ${today ? 'bg-[var(--mq-accent)] font-semibold text-white' : on ? 'bg-[var(--mq-paper-tint)] font-semibold' : ''}`}>{d.getDate()}</div>
                <div className="mx-auto mt-1 h-1 w-1 rounded-full" style={{ background: list.length ? 'var(--mq-accent)' : 'transparent' }} />
              </button>
            );
          })}
        </div>
      </div>
      {blocks === null ? (
        <p className="px-4 py-8 text-center text-sm text-[var(--mq-ink-faint)]">Loading…</p>
      ) : days.every((x) => !x.list.length) ? (
        <p className="px-4 py-8 text-center text-sm text-[var(--mq-ink-faint)]">No classes this week.</p>
      ) : days.filter((x) => x.list.length).map(({ d, list }) => (
        <div key={d.toISOString()} id={`day-${d.toDateString()}`} className="scroll-mt-28">
          <Caption>{d.toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric' })}</Caption>
          <div className="divide-y divide-[var(--mq-rule)] border-y border-[var(--mq-rule)] bg-white">
            {list.map((b) => (
              <div key={b.key} className="flex items-center gap-3 px-4 py-3">
                <div className="w-16 flex-none text-[15px] font-semibold tabular-nums">{b.start.toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' })}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px]">{b.rows.map((r) => r.student_name).join(', ')}</div>
                  <div className="truncate text-xs text-[var(--mq-ink-faint)]">{b.programs.map(short).join(', ')} · {b.type === 'main' ? 'Main' : 'Short'} · Week {b.rows[0]?.week} · {b.minutes} min</div>
                </div>
                {b.done ? <span className="text-xs text-[var(--mq-ink-faint)]">Done</span>
                  : b.cancelled ? <span className="text-xs text-red-700">Cancelled</span>
                    : b.link && d.toDateString() === todayKey && <a href={joinUrl(b.link)} target="_blank" rel="noreferrer" className="text-sm font-medium text-[var(--mq-accent)]">Start</a>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </PhoneScreen>
  );
}
