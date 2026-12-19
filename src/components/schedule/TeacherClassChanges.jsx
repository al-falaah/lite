// Teacher portal, Class changes (owner, 2026-12-20): requests to decide, moving a class, and leave.
import { useCallback, useState } from 'react';
import { AbsenceRequests, TeacherLeave } from './TimeAway';
import { ChangeRequests, TeacherMoveClass } from './ClassChanges';
import { CARD } from '../staff/styles';

const TABS = [['requests', 'Requests'], ['move', 'Move a class'], ['leave', 'Leave']];

/** Both kinds of request; says so when there are none. */
export function TeacherRequests({ teacher, onDecided, showEmpty = false, className = '' }) {
  const [counts, setCounts] = useState({ change: null, absence: null });
  const onChange = useCallback((n) => setCounts((c) => ({ ...c, change: n })), []);
  const onAbsence = useCallback((n) => setCounts((c) => ({ ...c, absence: n })), []);
  const none = counts.change === 0 && counts.absence === 0;
  return (
    <div className={`space-y-5 empty:hidden ${className}`}>
      <ChangeRequests onCount={onChange} onDecided={onDecided} />
      <AbsenceRequests teacher={teacher} onCount={onAbsence} onDecided={onDecided} />
      {showEmpty && none && (
        <section className={`${CARD} p-5`}>
          <h2 className="font-medium">Requests</h2>
          <p className="mt-1 text-sm text-gray-500">No requests are awaiting your decision.</p>
        </section>
      )}
    </div>
  );
}

export default function TeacherClassChanges({ teacher, phone = false }) {
  const [tab, setTab] = useState('requests');
  return (
    <div>
      <div className={`flex gap-5 border-b border-gray-200 text-sm ${phone ? 'px-0' : ''}`} role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`-mb-px border-b-2 py-2 ${tab === id ? 'border-wine-700 font-semibold text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="mt-5">
        {tab === 'requests' && <TeacherRequests teacher={teacher} showEmpty />}
        {tab === 'move' && <TeacherMoveClass teacher={teacher} />}
        {tab === 'leave' && <TeacherLeave teacher={teacher} />}
      </div>
    </div>
  );
}
