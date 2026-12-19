import { useMemo, useState } from 'react';
import { Video } from 'lucide-react';
import { PROGRAMS } from '../../../config/programs';
import { datedSchedules, isFinished } from '../../../services/courseItems';
import { SubscribeButton } from '../../schedule/ClassCalendar';
import { Caption } from './PhoneScreen';
import ChangeClassButton from '../../schedule/ChangeClassButton';

const UPCOMING_WEEKS = 4;
const joinUrl = (link) => (link.startsWith('http') ? link : `https://${link}`);

function length(cls) {
  const s = PROGRAMS[cls.program]?.schedule;
  return (cls.class_type === 'main' ? s?.session1?.duration : s?.session2?.duration) || '';
}

function status(cls, now) {
  if (cls.status === 'completed') return { text: 'Done', tone: 'text-[var(--mq-accent)]' };
  if (cls.status === 'cancelled') return { text: 'Cancelled', tone: 'text-[var(--mq-ink-faint)]' };
  if (cls.start && cls.start.getTime() + 2 * 3600000 < now) return { text: 'Not marked yet', tone: 'text-[var(--mq-ink-faint)]' };
  return null;
}

function ClassRow({ cls, join, now, studentId }) {
  const s = status(cls, now);
  const changeable = studentId && cls.status === 'scheduled' && cls.start && cls.start.getTime() > now && (cls.class_type === 'main' || cls.class_type === 'short');
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="w-10 flex-none text-center leading-tight">
        {cls.start ? (
          <>
            <div className="text-[11px] uppercase text-[var(--mq-ink-faint)]">{cls.start.toLocaleDateString('en-NZ', { weekday: 'short' })}</div>
            <div className="text-lg font-semibold">{cls.start.getDate()}</div>
          </>
        ) : <div className="text-[var(--mq-ink-faint)]">–</div>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[15px]">
          {cls.start ? cls.start.toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' }) : 'Time to be set'}
        </div>
        <div className="truncate text-xs text-[var(--mq-ink-faint)]">{cls.class_type === 'main' ? 'Main class' : 'Short class'}{length(cls) ? ` · ${length(cls)}` : ''}</div>
      </div>
      {join ? (
        <a href={joinUrl(cls.meeting_link)} target="_blank" rel="noopener noreferrer"
          className="inline-flex flex-none items-center gap-1.5 rounded-lg bg-[var(--mq-accent)] px-3 py-1.5 text-sm font-semibold text-white mashq-focus">
          <Video className="h-4 w-4" /> Join
        </a>
      ) : s && <span className={`flex-none text-xs font-medium ${s.tone}`}>{s.text}</span>}
      {changeable && (
        <ChangeClassButton mode="request" studentId={studentId} program={cls.program} scheduleId={cls.id} label="Change" icon={false}
          className="flex-none rounded-lg border border-[var(--mq-rule-strong)] px-2.5 py-1.5 text-sm font-medium text-[var(--mq-ink)] mashq-focus" />
      )}
    </div>
  );
}

/** Phone Classes tab: upcoming classes by week, or past classes. */
export default function PhoneClasses({ schedules, program, summary, studentId }) {
  const [view, setView] = useState('upcoming');
  const now = Date.now();
  const rows = useMemo(
    () => datedSchedules((schedules || []).filter((s) => s.program === program)),
    [schedules, program],
  );

  const pending = rows.filter((r) => !isFinished(r));
  const current = pending.length ? Math.min(...pending.map((r) => r.overall_week)) : null;
  const order = (a, b) => (a.overall_week - b.overall_week) || ((a.start || 0) - (b.start || 0)) || (a.class_type === 'main' ? -1 : 1);
  const upcoming = pending.filter((r) => r.overall_week < (current ?? 0) + UPCOMING_WEEKS).sort(order);
  const past = rows.filter(isFinished).sort((a, b) => order(b, a));
  const nextId = upcoming.find((r) => r.status === 'scheduled' && r.meeting_link && (!r.start || r.start.getTime() + 2 * 3600000 > now))?.id;

  const groups = [];
  (view === 'upcoming' ? upcoming : past).forEach((r) => {
    const g = groups[groups.length - 1];
    if (g && g.week === r.overall_week) g.rows.push(r);
    else groups.push({ week: r.overall_week, rows: [r] });
  });

  return (
    <div className="-mx-4 sm:-mx-6">
      {summary && <p className="px-4 pb-1 text-sm text-[var(--mq-ink-faint)]">{summary}</p>}
      <div className="mx-4 mt-2 flex rounded-lg bg-[var(--mq-paper-tint)] p-0.5 text-sm" role="radiogroup" aria-label="Which classes">
        {[['upcoming', 'Upcoming'], ['past', 'Past']].map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
            className={`flex-1 rounded-md py-1.5 mashq-focus ${view === v ? 'bg-white font-semibold text-[var(--mq-ink)] shadow-sm' : 'text-[var(--mq-ink-soft)]'}`}>{l}</button>
        ))}
      </div>

      {groups.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-[var(--mq-ink-faint)]">
          {view === 'upcoming' ? 'No classes scheduled yet. Your teacher will add them.' : 'No past classes yet.'}
        </p>
      ) : groups.map((g) => (
        <div key={g.week}>
          <Caption>Week {g.week}{g.week === current && view === 'upcoming' ? ' · now' : ''}</Caption>
          <div className="divide-y divide-[var(--mq-rule)] border-y border-[var(--mq-rule)] bg-white">
            {g.rows.map((r) => <ClassRow key={r.id} cls={r} join={r.id === nextId} now={now} studentId={studentId} />)}
          </div>
        </div>
      ))}

      <div className="px-4 pt-5">
        <SubscribeButton className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--mq-accent)]" />
      </div>
    </div>
  );
}
