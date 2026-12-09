import { useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, Mic, Video } from 'lucide-react';
import { PROGRAMS } from '../../config/programs';
import { datedSchedules, fmtDue } from '../../services/courseItems';

const CARD = 'rounded-lg border border-[var(--mq-rule)] bg-white';
const CAPTION = 'text-sm font-medium text-[var(--mq-ink-faint)]';
const BTN_PRIMARY = 'inline-flex items-center justify-center gap-2 rounded-md bg-[var(--mq-accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--mq-accent-deep)] mashq-focus';
const BTN_SECONDARY = 'inline-flex items-center justify-center gap-2 rounded-md border border-[var(--mq-rule-strong)] bg-white px-4 py-2 text-sm font-medium text-[var(--mq-ink)] hover:bg-[var(--mq-paper-tint)] mashq-focus';

// "1 Hour" → 60, "30 mins" → 30
const toMinutes = (d) => {
  const s = String(d || '').toLowerCase();
  const h = s.match(/(\d+(?:\.\d+)?)\s*h/);
  const m = s.match(/(\d+)\s*m/);
  return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0) || 60;
};

const classMinutes = (cls) => {
  const sched = PROGRAMS[cls.program]?.schedule;
  return toMinutes(cls.class_type === 'main' ? sched?.session1?.duration : sched?.session2?.duration);
};

const classLabel = (cls) => (cls.class_type === 'main' ? 'Main class' : 'Follow-up and assessment');

function dayLabel(date, now) {
  const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
  const d1 = new Date(date); d1.setHours(0, 0, 0, 0);
  const days = Math.round((d1 - d0) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return date.toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'short' });
}

const timeLabel = (date) => date.toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' });

function countdown(start, minutes, now) {
  const diff = start - now;
  if (diff <= 0 && now < start.getTime() + minutes * 60000) return { text: 'Live now', live: true };
  const mins = Math.round(diff / 60000);
  if (mins < 60) return { text: `Starts in ${mins} min` };
  if (mins < 24 * 60) return { text: `Starts in ${Math.floor(mins / 60)} h ${mins % 60} min` };
  return null;
}

const joinUrl = (link) => (link.startsWith('http') ? link : `https://${link}`);

/**
 * Student home: what is next and where they stand.
 * Next class (with Join), continue lessons, recitation waiting, progress.
 */
export default function StudentHome({
  firstName,
  enrollment, // active enrolment shown on Home
  contextInfo, // { programName, currentWeek, totalWeeks, milestoneName }
  schedules,
  mastery, // { pct, hasTest }
  attendance, // { completed, total, pct }
  recitationPrompt,
  dueItems = [], // [{ item, date }] unfinished items due soon
  onOpenItem, // (itemId) => void
  onContinue,
  onOpenClasses,
  onOpenRecitation,
  compact = false, // phone layout
  onSwitch, // phone: change program (shown with 2+ programs)
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const upcoming = datedSchedules((schedules || []).filter((c) => c.program === enrollment?.program), new Date(now))
    .filter((c) => c.status === 'scheduled' && c.start)
    .map((c) => ({ ...c, minutes: classMinutes(c) }))
    .filter((c) => c.start.getTime() + c.minutes * 60000 > now)
    .sort((a, b) => a.start - b.start);
  const next = upcoming[0];
  const after = upcoming[1];
  const cd = next ? countdown(next.start, next.minutes, now) : null;

  const pct = mastery?.pct ?? 0;

  // Phone: next class, then this week's work as ruled rows. Nothing else.
  if (compact) {
    return (
      <div className="-mx-4 sm:-mx-6">
        <div className="px-4">
          <p className="text-sm text-[var(--mq-ink-faint)]">Assalāmu ʿalaykum</p>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight text-[var(--mq-ink)]">{firstName || 'Student'}</h1>
          {contextInfo && (
            <p className="mt-1 text-sm text-[var(--mq-ink-faint)]">
              {contextInfo.programName} · Week {contextInfo.currentWeek} of {contextInfo.totalWeeks}
              {onSwitch && <button onClick={onSwitch} className="ml-2 font-medium text-[var(--mq-accent)] mashq-focus">Switch</button>}
            </p>
          )}
        </div>

        <p className="px-4 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-wider text-[var(--mq-ink-faint)]">Next class</p>
        <div className="mx-4 rounded-xl border border-[var(--mq-rule)] bg-white p-4">
          {next ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <p className="text-[15px] font-semibold text-[var(--mq-ink)]">{dayLabel(next.start, now)}, {timeLabel(next.start)}</p>
                {cd && <span className={`flex-none text-xs font-medium ${cd.live ? 'text-green-700' : 'text-[var(--mq-ink-faint)]'}`}>{cd.text}</span>}
              </div>
              <p className="text-sm text-[var(--mq-ink-faint)]">{classLabel(next)} · {next.minutes >= 60 ? `${next.minutes / 60} hour${next.minutes > 60 ? 's' : ''}` : `${next.minutes} min`}</p>
              {next.meeting_link && (
                <a href={joinUrl(next.meeting_link)} target="_blank" rel="noopener noreferrer" className={`${BTN_PRIMARY} mt-3 w-full rounded-lg py-2.5`}>
                  <Video className="h-4 w-4" /> Join class
                </a>
              )}
            </>
          ) : (
            <p className="text-sm text-[var(--mq-ink-soft)]">No upcoming class yet. Your teacher will add it.</p>
          )}
        </div>

        <p className="px-4 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-wider text-[var(--mq-ink-faint)]">Due this week</p>
        <ul className="divide-y divide-[var(--mq-rule)] border-y border-[var(--mq-rule)] bg-white">
          {recitationPrompt && (
            <li>
              <button onClick={onOpenRecitation} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[var(--mq-paper-tint)] mashq-focus">
                <Mic className="h-5 w-5 flex-none text-[var(--mq-accent)]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-[var(--mq-ink)]">{recitationPrompt.kind === 'reviewed' ? 'Your recitation was reviewed' : 'Recitation from your teacher'}</span>
                  <span className="block text-xs text-[var(--mq-ink-faint)]">{recitationPrompt.kind === 'reviewed' ? 'See your grade and feedback' : 'Record it and send it'}</span>
                </span>
                <ArrowRight className="h-4 w-4 flex-none text-gray-300" />
              </button>
            </li>
          )}
          {dueItems.length === 0 && !recitationPrompt && (
            <li className="px-4 py-3 text-sm text-[var(--mq-ink-faint)]">Nothing due in the next 7 days.</li>
          )}
          {dueItems.slice(0, 6).map(({ item, date }) => {
            const overdue = date < new Date(now);
            return (
              <li key={item.id}>
                <button onClick={() => onOpenItem?.(item.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[var(--mq-paper-tint)] mashq-focus">
                  <span className="h-5 w-5 flex-none rounded-full border-[1.5px] border-gray-300" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] text-[var(--mq-ink)]" dir="auto">{item.title}</span>
                    <span className={`block text-xs ${overdue ? 'font-medium text-red-700' : 'text-[var(--mq-ink-faint)]'}`}>
                      {item.week_number ? `Week ${item.week_number} · ` : ''}{overdue ? 'Overdue · ' : 'Due '}{fmtDue(date)}
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 flex-none text-gray-300" />
                </button>
              </li>
            );
          })}
        </ul>
        {onContinue && (
          <div className="px-4 pt-4">
            <button onClick={onContinue} className="inline-flex items-center gap-1 text-sm font-medium text-[var(--mq-accent)] mashq-focus">
              Continue lessons <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--mq-ink)]">
          Assalāmu ʿalaykum{firstName ? `, ${firstName}` : ''}
        </h1>
        {contextInfo && (
          <p className="mt-1 text-sm text-[var(--mq-ink-faint)]">
            {contextInfo.programName} · Week {contextInfo.currentWeek} of {contextInfo.totalWeeks}
          </p>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Next class */}
        <section className={`${CARD} p-5 lg:col-span-2`}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className={CAPTION}>Next class</p>
              {next ? (
                <>
                  <p className="mt-1 text-lg font-semibold text-[var(--mq-ink)]">
                    {dayLabel(next.start, now)}, {timeLabel(next.start)}
                  </p>
                  <p className="mt-0.5 text-sm text-[var(--mq-ink-soft)]">
                    {classLabel(next)} · {next.minutes >= 60 ? `${next.minutes / 60} hour${next.minutes > 60 ? 's' : ''}` : `${next.minutes} min`}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-[var(--mq-ink-soft)]">No upcoming class is scheduled yet. Your teacher will add it.</p>
              )}
            </div>
            {cd && (
              <span className={`flex-none rounded-full px-2.5 py-1 text-xs font-medium ${cd.live ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>
                {cd.text}
              </span>
            )}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {next?.meeting_link && (
              <a href={joinUrl(next.meeting_link)} target="_blank" rel="noopener noreferrer" className={BTN_PRIMARY}>
                <Video className="h-4 w-4" /> Join class
              </a>
            )}
            <button onClick={onOpenClasses} className={BTN_SECONDARY}>
              <CalendarDays className="h-4 w-4" /> Timetable
            </button>
          </div>
          {after && (
            <p className="mt-5 border-t border-[var(--mq-rule-soft)] pt-4 text-sm text-[var(--mq-ink-soft)]">
              Then: <span className="text-[var(--mq-ink)]">{dayLabel(after.start, now)}, {timeLabel(after.start)}</span> · {classLabel(after)}
            </p>
          )}
        </section>

        {/* Progress */}
        <section className={`${CARD} p-5`}>
          <p className={CAPTION}>Program progress</p>
          <p className="mt-1 text-lg font-semibold text-[var(--mq-ink)]">{pct}%</p>
          <div className="mt-2 h-2 rounded-full bg-[var(--mq-paper-tint)]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-2 rounded-full bg-[var(--mq-accent)]" style={{ width: `${pct}%` }} />
          </div>
          <dl className="mt-4 space-y-2 text-sm">
            {contextInfo?.milestoneName && (
              <div className="flex justify-between gap-3"><dt className="text-[var(--mq-ink-faint)]">Milestone</dt><dd className="text-right text-[var(--mq-ink)]">{contextInfo.milestoneName}</dd></div>
            )}
            {attendance && (
              <div className="flex justify-between gap-3"><dt className="text-[var(--mq-ink-faint)]">Classes attended</dt><dd className="text-[var(--mq-ink)]">{attendance.completed} of {attendance.total}</dd></div>
            )}
            <div className="flex justify-between gap-3"><dt className="text-[var(--mq-ink-faint)]">Based on</dt><dd className="text-[var(--mq-ink)]">{mastery?.hasTest ? 'tests and attendance' : 'attendance'}</dd></div>
          </dl>
        </section>

        {/* Due this week */}
        <section className={`${CARD} p-5 ${recitationPrompt ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
          <div className="flex items-start justify-between gap-4">
            <p className={CAPTION}>Due this week</p>
            {onContinue && (
              <button onClick={onContinue} className="inline-flex items-center gap-1 text-sm font-medium text-[var(--mq-accent)] hover:underline mashq-focus">
                Continue lessons <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
          {dueItems.length === 0 ? (
            <p className="mt-2 text-sm text-[var(--mq-ink-soft)]">Nothing due in the next 7 days.</p>
          ) : (
            <ul className="mt-2 divide-y divide-[var(--mq-rule-soft)]">
              {dueItems.slice(0, 5).map(({ item, date }) => {
                const overdue = date < new Date(now);
                return (
                  <li key={item.id}>
                    <button onClick={() => onOpenItem?.(item.id)} className="flex w-full items-center gap-3 py-2.5 text-left text-sm hover:text-[var(--mq-accent)] mashq-focus">
                      <span className="min-w-0 flex-1 truncate font-medium text-[var(--mq-ink)]" dir="auto">{item.title}</span>
                      {item.week_number && <span className="hidden shrink-0 text-xs text-[var(--mq-ink-faint)] sm:inline">Week {item.week_number}</span>}
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${overdue ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>
                        {overdue ? 'Overdue · ' : ''}{fmtDue(date)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Recitation from the teacher */}
        {recitationPrompt && (
          <section className={`${CARD} p-5`}>
            <p className={CAPTION}>Recitation</p>
            <p className="mt-1 font-medium text-[var(--mq-ink)]">
              {recitationPrompt.kind === 'reviewed' ? 'Your teacher has reviewed your reading' : 'A passage is waiting for you'}
            </p>
            <p className="mt-0.5 text-sm text-[var(--mq-ink-faint)]">
              {recitationPrompt.kind === 'reviewed' ? 'See your grade and feedback.' : 'Record it and send it to your teacher.'}
            </p>
            <button onClick={onOpenRecitation} className={`${BTN_PRIMARY} mt-4`}>
              <Mic className="h-4 w-4" /> {recitationPrompt.kind === 'reviewed' ? 'See feedback' : 'Open recitation'}
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
