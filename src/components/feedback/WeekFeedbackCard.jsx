import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { feedbackEnabled, feedbackWeek, getMyFeedback, saveFeedback } from '../../services/weekFeedback';
import { StarsPick } from './Stars';

/**
 * Student home: "How was week N?" once a week's classes are done. Optional:
 * the student can skip, and it never blocks anything. Shown until answered
 * or skipped, or until the next week finishes.
 */
export default function WeekFeedbackCard({ studentId, program, schedules, compact = false }) {
  const week = program ? feedbackWeek(schedules, program) : null;
  const [ask, setAsk] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let live = true;
    setAsk(false); setSent(false); setRating(0); setComment('');
    if (!studentId || !program || !week) return undefined;
    (async () => {
      try {
        if (!(await feedbackEnabled(program))) return;
        const mine = await getMyFeedback(studentId, program, week);
        if (live && !mine) setAsk(true);
      } catch (e) {
        console.error('Could not load weekly feedback:', e);
      }
    })();
    return () => { live = false; };
  }, [studentId, program, week]);

  const send = async (skipped) => {
    setBusy(true);
    try {
      await saveFeedback({ studentId, program, week, rating, comment, skipped });
      if (skipped) setAsk(false); else setSent(true);
    } catch (e) {
      console.error(e);
      toast.error('Could not send your feedback. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!ask) return null;

  const wrap = compact ? 'mx-4 mt-5 rounded-xl border border-amber-200 bg-white p-4' : 'rounded-lg border border-amber-200 bg-white p-5';

  if (sent) {
    return (
      <section className={wrap}>
        <p className="text-sm font-medium text-[var(--mq-ink)]">Thank you. Your feedback for week {week} has been sent.</p>
        <button onClick={() => setAsk(false)} className="mt-2 text-sm font-medium text-[var(--mq-accent)] mashq-focus">Close</button>
      </section>
    );
  }

  return (
    <section className={wrap} aria-labelledby="week-feedback-title">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--mq-ink-faint)]">Week {week} is done</p>
          <h2 id="week-feedback-title" className="mt-1 font-semibold text-[var(--mq-ink)]">How was this week?</h2>
        </div>
        <button onClick={() => send(true)} disabled={busy} className="text-sm text-[var(--mq-ink-faint)] hover:text-[var(--mq-ink)] mashq-focus">Skip</button>
      </div>
      <div className="mt-3"><StarsPick value={rating} onChange={setRating} /></div>
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={2000} dir="auto"
        placeholder="Anything that helped, or that could be better? (optional)"
        className="mt-3 w-full rounded-md border border-[var(--mq-rule-strong)] px-3 py-2 text-base sm:text-sm focus:border-[var(--mq-accent)] focus:outline-none" />
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="text-xs text-[var(--mq-ink-faint)]">Your teacher and the academic team see this.</p>
        <button onClick={() => send(false)} disabled={busy || !rating}
          className="rounded-md bg-[var(--mq-accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--mq-accent-deep)] disabled:opacity-50 mashq-focus">
          {busy ? 'Sending…' : 'Send'}
        </button>
      </div>
    </section>
  );
}
