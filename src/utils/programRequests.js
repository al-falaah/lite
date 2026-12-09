/** Requests worth showing: waiting, approved and not yet paid, or turned down in the last 30 days. */
export function openRequests(requests, enrolledPrograms) {
  const month = Date.now() - 30 * 86400000;
  return (requests || []).filter((r) =>
    r.status === 'pending'
    || (r.status === 'approved' && !enrolledPrograms.includes(r.program))
    || (r.status === 'rejected' && new Date(r.reviewed_at || r.submitted_at) > month));
}
