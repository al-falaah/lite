// Student portal, Class changes (owner, 2026-12-20): reschedule a class, or request an absence.
import { useEffect, useState } from 'react';
import RescheduleForm from '../schedule/RescheduleForm';
import { MyClassChanges } from '../schedule/ClassChanges';
import StudentAbsence from './StudentAbsence';
import { listTimeAway, markTimeAwaySeen } from '../../services/timeAway';
import { listClassChanges } from '../../services/classChanges';

const TABS = [['reschedule', 'Reschedule'], ['absence', 'Absence']];

export default function StudentClassChanges({ studentId, schedules, program, phone = false }) {
  const [tab, setTab] = useState('reschedule');
  const [sent, setSent] = useState(0);

  // Opening the page counts as seeing every change and decision on it.
  useEffect(() => {
    Promise.all([listTimeAway().catch(() => []), listClassChanges().catch(() => [])])
      .then(([rows, changes]) => markTimeAwaySeen(rows, 'student', changes));
  }, []);

  return (
    <div className={phone ? 'px-4' : ''}>
      <div className="flex gap-5 border-b border-[var(--mq-rule)] text-sm" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`-mb-px border-b-2 py-2 mashq-focus ${tab === id ? 'border-[var(--mq-accent)] font-semibold text-[var(--mq-ink)]' : 'border-transparent text-[var(--mq-ink-faint)]'}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'reschedule' ? (
        <section className="mt-5 rounded-lg border border-[var(--mq-rule)] bg-[var(--mq-paper-raised)] p-5">
          <h2 className="text-base font-semibold text-[var(--mq-ink)]">Reschedule a class</h2>
          <p className="mt-1 mb-4 text-sm text-[var(--mq-ink-soft)]">Move one class to another day or time in the same week, or change your regular time. Your teacher approves each change.</p>
          <RescheduleForm mode="request" studentId={studentId} program={program} rows={schedules} phone={phone} onDone={() => setSent((n) => n + 1)} />
          <MyClassChanges refreshKey={sent} />
        </section>
      ) : (
        <div className={`mt-5 ${phone ? '-mx-4' : ''}`}><StudentAbsence schedules={schedules} program={program} phone={phone} /></div>
      )}
    </div>
  );
}
