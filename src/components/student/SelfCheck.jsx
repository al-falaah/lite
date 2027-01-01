import { useRef, useState } from 'react';
import { toast } from 'sonner';
import ArabicRuns from './ArabicRuns';
import { CHECK_ANSWERS, CHECK_DAYS, checkStatements, saveSelfCheck } from '../../services/courseItems';

const ON = {
  not_yet: 'border-red-700 bg-red-50 text-red-800',
  almost: 'border-amber-600 bg-amber-50 text-amber-800',
  yes: 'border-green-700 bg-green-50 text-green-800',
};

/**
 * "Check your learning": one answer for each statement and the days practised.
 * Every tap saves. saved: { answers: [{s, a}], days }. Without student it only shows the form.
 */
export default function SelfCheck({ item, saved, student, onSaved }) {
  const statements = checkStatements(item.content);
  const [form, setForm] = useState(() => ({
    answers: Object.fromEntries((saved?.answers || []).filter((x) => x.a && statements.includes(x.s)).map((x) => [x.s, x.a])),
    days: saved?.days || [],
  }));
  const [status, setStatus] = useState(''); // '' | saving | saved | failed
  const latest = useRef(form);
  const queue = useRef(Promise.resolve());

  if (!statements.length) return <p className="text-gray-600">No statements have been added yet.</p>;

  const save = () => {
    setStatus('saving');
    // One save at a time, so an earlier tap cannot land after a later one.
    queue.current = queue.current.then(async () => {
      const now = latest.current;
      try {
        const done = await saveSelfCheck(item.id, now.answers, now.days);
        onSaved?.(item.id, { answers: statements.map((s) => ({ s, a: now.answers[s] || null })), days: now.days }, done);
        if (latest.current === now) setStatus('saved');
      } catch (e) {
        console.error('Could not save the self-check:', e);
        if (latest.current === now) { setStatus('failed'); toast.error('Could not save. Check your connection and try again.'); }
      }
    });
  };
  const change = (patch) => {
    latest.current = { ...latest.current, ...patch };
    setForm(latest.current);
    save();
  };
  const answer = (s, a) => change({ answers: { ...latest.current.answers, [s]: a } });
  const toggleDay = (d) => {
    const { days } = latest.current;
    change({ days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort() });
  };
  const left = statements.filter((s) => !form.answers[s]).length;

  return (
    <div>
      <p className="text-gray-700">
        {student ? 'Answer honestly. Your teacher sees your answers and helps you with anything marked “Not yet”.' : 'Students answer here. Their teacher sees the answers.'}
      </p>

      <ul className="mt-6 divide-y divide-gray-200 border-y border-gray-200">
        {statements.map((s) => (
          <li key={s} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <span className="text-gray-900"><ArabicRuns text={s} /></span>
            <div role="group" aria-label={s} className="flex shrink-0 gap-2">
              {CHECK_ANSWERS.map((o) => {
                const on = form.answers[s] === o.id;
                return (
                  <button key={o.id} type="button" aria-pressed={on} disabled={!student} onClick={() => answer(s, o.id)}
                    className={`min-h-[44px] flex-1 rounded-md border px-3.5 text-sm font-medium sm:flex-none ${on ? ON[o.id] : 'border-gray-300 text-gray-700 enabled:hover:bg-gray-50'}`}>
                    {o.label}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-8 font-medium text-gray-900" id={`days-${item.id}`}>Days I practised this week</p>
      <div className="mt-3 grid grid-cols-7 gap-1.5 sm:max-w-md sm:gap-2" role="group" aria-labelledby={`days-${item.id}`}>
        {CHECK_DAYS.map((label, d) => {
          const on = form.days.includes(d);
          return (
            <button key={label} type="button" aria-pressed={on} disabled={!student} onClick={() => toggleDay(d)}
              className={`min-h-[44px] rounded-md border text-sm font-medium ${on ? 'border-wine-700 bg-wine-700 text-white' : 'border-gray-300 text-gray-700 enabled:hover:bg-gray-50'}`}>
              {label}
            </button>
          );
        })}
      </div>

      {student && (
        <p className="mt-6 text-sm text-gray-600" role="status">
          {status === 'failed' ? (
            <span className="text-red-700">Not saved. <button type="button" onClick={save} className="font-medium underline">Try again</button></span>
          ) : status === 'saving' ? 'Saving…'
            : left ? `${status === 'saved' ? 'Saved. ' : ''}${left} left to answer.`
              : 'Saved. You can change an answer as you improve.'}
        </p>
      )}
    </div>
  );
}
