// Student portal, Classes: request an absence, and see requests and teacher leave (owner, 2026-12-18;
// mockup docs/mockups/time-away-mockup.html). Classes move one week later once the teacher approves.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import DateRangeCalendar from '../common/DateRangeCalendar';
import { fmtRange, listTimeAway, markTimeAwaySeen, removeTimeAway, requestAbsence, ymdLocal } from '../../services/timeAway';
import { LIVE, useLive } from '../../services/live';

const weekdayOf = (d) => new Date(`${d}T00:00`).toLocaleDateString('en-NZ', { weekday: 'long' }).toLowerCase();

const STATUS = {
  pending: { text: 'Awaiting your teacher', tone: 'bg-amber-50 text-amber-800' },
  approved: { text: 'Approved: classes moved', tone: 'bg-green-50 text-green-800' },
  declined: { text: 'Declined', tone: 'bg-gray-100 text-gray-700' },
};

export default function StudentAbsence({ schedules, program, phone = false }) {
  const [range, setRange] = useState({ from: '', to: '' });
  const [reason, setReason] = useState('');
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);

  // The student's class days are marked on the calendar; a request must include at least one.
  const classDays = useMemo(() => new Set((schedules || []).filter((s) => s.program === program && s.day_of_week)
    .map((s) => String(s.day_of_week).toLowerCase())), [schedules, program]);
  const isClassDay = useCallback((d) => classDays.has(weekdayOf(d)), [classDays]);

  const load = useCallback(() => listTimeAway().then((l) => { setList(l.filter((r) => r.ends_on >= ymdLocal(new Date()))); markTimeAwaySeen(l, 'student'); }).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);
  useLive(LIVE.requests, load);

  const { from, to } = range;
  const hasClass = useMemo(() => {
    if (!from || !to || !classDays.size) return !!from;
    for (let d = new Date(`${from}T00:00`); ymdLocal(d) <= to; d.setDate(d.getDate() + 1)) if (isClassDay(ymdLocal(d))) return true;
    return false;
  }, [from, to, classDays, isClassDay]);

  const send = async () => {
    setBusy(true);
    try {
      await requestAbsence(from, to, reason.trim());
      toast.success('Your request has been sent to your teacher.');
      setRange({ from: '', to: '' }); setReason('');
      await load();
    } catch (e) {
      toast.error(e.message || 'Could not send the request');
    } finally { setBusy(false); }
  };
  const withdraw = async (id) => {
    try { await removeTimeAway(id); toast.success('Request withdrawn.'); await load(); }
    catch (e) { toast.error(e.message || 'Could not withdraw the request'); }
  };

  const todayYmd = ymdLocal(new Date());
  const label = 'mb-1 block text-xs font-medium text-[var(--mq-ink-soft)]';
  return (
    <section className={`${phone ? 'mx-4 mt-6' : ''} rounded-lg border border-[var(--mq-rule)] bg-[var(--mq-paper-raised)] p-5`}>
      <h2 className="text-base font-semibold text-[var(--mq-ink)]">Request an absence</h2>
      <p className="mt-1 text-sm text-[var(--mq-ink-soft)]">If you are unable to attend, your teacher can move your classes one week later. No lessons are missed.</p>

      <div className="mt-4">
        <span className={label}>Dates</span>
        <DateRangeCalendar value={range} onChange={setRange} min={todayYmd} maxDays={28}
          marked={classDays.size ? isClassDay : undefined} legend={classDays.size ? 'Class day' : undefined} />
        {from && !hasClass && <p className="mt-2 text-xs text-[var(--mq-yellow)]">You have no class on these dates.</p>}
      </div>
      <label className="mt-4 block">
        <span className={label}>Reason (shared with your teacher)</span>
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="For example: travelling"
          className="w-full rounded-md border border-[var(--mq-rule)] bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--mq-accent)]/20" />
      </label>
      <div className="mt-4 flex justify-end">
        <button disabled={!from || !hasClass || busy} onClick={send}
          className={`${phone ? 'w-full' : ''} rounded-md bg-[var(--mq-accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 mashq-focus`}>
          {busy ? 'Sending…' : 'Send request to my teacher'}
        </button>
      </div>

      {list.length > 0 && (
        <ul className="mt-5 divide-y divide-[var(--mq-rule)] border-t border-[var(--mq-rule)]">
          {list.map((r) => {
            const mine = !!r.student_id;
            const s = mine ? STATUS[r.status] : { text: 'Teacher on leave: classes moved', tone: 'bg-gray-100 text-gray-700' };
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="text-[var(--mq-ink)]">
                  {fmtRange(r.starts_on, r.ends_on)}
                  {!mine && r.note ? <span className="text-[var(--mq-ink-faint)]"> · {r.note}</span> : null}
                </span>
                <span className="flex items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.tone}`}>{s.text}</span>
                  {mine && r.status !== 'declined' && r.starts_on > todayYmd && (
                    <button onClick={() => withdraw(r.id)} className="text-xs font-medium text-[var(--mq-accent)] mashq-focus">Withdraw</button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
