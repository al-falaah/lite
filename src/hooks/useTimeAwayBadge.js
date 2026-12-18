import { useEffect, useState } from 'react';
import { onTimeAwayChange, timeAwayBadge } from '../services/timeAway';

/** Sidebar badge for Leave and absences; kind is 'teacher', 'student' or 'staff', or null for none. */
export default function useTimeAwayBadge(kind) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!kind) return undefined;
    let live = true;
    const count = () => timeAwayBadge(kind).then((v) => { if (live) setN(v); }).catch(() => {});
    count();
    const off = onTimeAwayChange(count);
    return () => { live = false; off(); };
  }, [kind]);
  return kind ? n : 0;
}
