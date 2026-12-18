// Date helpers for the leave and absence forms (components/schedule/TimeAway.jsx, student/StudentAbsence.jsx).
import { datedSchedules, isFinished } from '../../services/courseItems';
import { blocksFor } from '../../services/timeAway';

const DAY = 86400000;

/**
 * Classes that a leave or absence from–to would move: those that now fall inside it, with their new dates.
 * rows: raw class_schedules rows (one program per student).
 */
export function movesFor(rows, from, to) {
  if (!rows?.length || !from || !to) return [];
  const before = datedSchedules(rows);
  const after = Object.fromEntries(datedSchedules(rows, new Date(), blocksFor(rows, from, to)).map((r) => [r.id, r]));
  const [lo, hi] = [new Date(`${from}T00:00`), new Date(new Date(`${to}T00:00`).getTime() + DAY)];
  return before
    .filter((r) => !isFinished(r) && r.start && r.start >= lo && r.start < hi && after[r.id]?.start)
    .map((r) => ({ ...r, to: after[r.id].start }))
    .sort((a, b) => a.start - b.start);
}

