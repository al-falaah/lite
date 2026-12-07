import { useEffect, useState } from 'react';
import { supabase } from '../../services/supabase';
import { PROGRAMS } from '../../config/programs';
import { Segmented } from '../common/Picker';
import { Toolbar, TableCard, Pill, SidePanel, Kpi } from '../staff/ui';
import { SEARCH, THEAD, ROW, ROW_ON, dateLong } from '../staff/styles';

// Academic dean: milestone and final exam results per student and program
// (student_program_results). A row opens the student's test history.

const short = (p) => PROGRAMS[p]?.shortName || p;
const pct = (n) => (n == null ? '–' : `${Number(n).toFixed(0)}%`);
const STATUS = { passed: ['Passed', 'green'], failed: ['Failed', 'red'], in_progress: ['In progress', 'amber'] };

export default function TestResultsDashboard() {
  const [results, setResults] = useState(null);
  const [program, setProgram] = useState('all');
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from('student_program_results').select('*').order('computed_at', { ascending: false });
      if (error) console.error(error);
      const ids = [...new Set((data || []).map((r) => r.student_id))];
      const { data: people } = ids.length ? await supabase.from('profiles').select('id, full_name, email').in('id', ids) : { data: [] };
      const byId = Object.fromEntries((people || []).map((p) => [p.id, p]));
      setResults((data || []).map((r) => ({ ...r, name: byId[r.student_id]?.full_name || 'Unknown', email: byId[r.student_id]?.email || '' })));
    })();
  }, []);

  const all = results || [];
  const t = q.trim().toLowerCase();
  const shown = all.filter((r) => (program === 'all' || r.program_id === program)
    && (status === 'all' || r.status === status)
    && (!t || r.name.toLowerCase().includes(t) || r.email.toLowerCase().includes(t)));
  const done = all.filter((r) => r.status !== 'in_progress');
  const avg = all.filter((r) => r.milestone_average != null);
  const key = (r) => `${r.student_id}_${r.program_id}`;

  return (
    <div className={open ? 'lg:pr-[440px]' : ''}>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Students" value={results ? all.length : '…'} sub="with a test result" />
        <Kpi label="Passed" value={results ? all.filter((r) => r.status === 'passed').length : '…'} sub={done.length ? `${Math.round((all.filter((r) => r.status === 'passed').length / done.length) * 100)}% of those finished` : ''} />
        <Kpi label="Milestone average" value={results ? (avg.length ? pct(avg.reduce((s, r) => s + Number(r.milestone_average), 0) / avg.length) : '–') : '…'} />
        <Kpi label="Failed" value={results ? all.filter((r) => r.status === 'failed').length : '…'} tone="text-red-700" sub="need follow-up" />
      </div>

      <Toolbar>
        <Segmented size="sm" value={program} onChange={setProgram} ariaLabel="Program"
          options={[{ value: 'all', label: 'All' }, ...Object.values(PROGRAMS).map((p) => ({ value: p.id, label: p.shortName }))]} />
        <Segmented size="sm" value={status} onChange={setStatus} ariaLabel="Status"
          options={[{ value: 'all', label: 'Any result' }, { value: 'passed', label: 'Passed' }, { value: 'failed', label: 'Failed' }, { value: 'in_progress', label: 'In progress' }]} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className={`${SEARCH} ml-auto`} />
      </Toolbar>

      <TableCard loading={!results} empty={!shown.length} emptyText={all.length ? 'No results match.' : 'Results appear once students take their tests.'}>
        <table className="w-full min-w-[720px] text-sm">
          <thead className={THEAD}>
            <tr><th className="px-5 py-2.5">Student</th><th className="px-3">Program</th><th className="px-3">Milestone average</th><th className="px-3">Final exam</th><th className="px-3">Weighted total</th><th className="px-5 text-right">Result</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shown.map((r) => {
              const [label, tone] = STATUS[r.status] || [r.status, 'gray'];
              return (
                <tr key={r.id} onClick={() => setOpen(r)} className={open && key(open) === key(r) ? ROW_ON : ROW}>
                  <td className="px-5 py-3"><div className="font-medium">{r.name}</div><div className="text-xs text-gray-500">{r.email}</div></td>
                  <td className="px-3">{short(r.program_id)}</td>
                  <td className="px-3 tabular-nums">{pct(r.milestone_average)}</td>
                  <td className="px-3 tabular-nums">{pct(r.final_exam_score)}{r.final_exam_attempts > 1 && <span className="text-xs text-gray-500"> · {r.final_exam_attempts} tries</span>}</td>
                  <td className="px-3 font-medium tabular-nums">{pct(r.weighted_total)}</td>
                  <td className="px-5 text-right"><Pill tone={tone}>{label}</Pill></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>

      {open && <History key={key(open)} result={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function History({ result: r, onClose }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    supabase.from('test_attempts').select('*').eq('student_id', r.student_id).eq('program_id', r.program_id)
      .in('status', ['completed', 'timed_out']).order('completed_at', { ascending: true })
      .then(({ data }) => setRows(data || []));
  }, [r.student_id, r.program_id]);
  const milestones = PROGRAMS[r.program_id]?.milestones || [];

  return (
    <SidePanel kicker={`${short(r.program_id)} · test history`} title={r.name} onClose={onClose}>
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">Milestones</p><p className="text-lg font-semibold tabular-nums">{pct(r.milestone_average)}</p></div>
        <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">Final exam</p><p className="text-lg font-semibold tabular-nums">{pct(r.final_exam_score)}</p></div>
        <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">Weighted</p><p className="text-lg font-semibold tabular-nums">{pct(r.weighted_total)}</p></div>
      </div>
      {rows === null ? <p className="text-gray-500">Loading…</p> : rows.length === 0 ? <p className="text-gray-500">No finished tests.</p> : (
        <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
          {rows.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{a.type === 'final_exam' ? 'Final exam' : `Milestone ${a.milestone_index + 1}${milestones[a.milestone_index] ? ` · ${milestones[a.milestone_index].name}` : ''}`}</p>
                <p className="text-xs text-gray-500">{dateLong(a.completed_at)}{a.status === 'timed_out' ? ' · ran out of time' : ''}</p>
              </div>
              <span className="tabular-nums text-gray-600">{a.score ?? '–'}/{a.total_questions ?? '–'}</span>
              <span className="w-12 text-right font-medium tabular-nums">{pct(a.percentage)}</span>
            </li>
          ))}
        </ul>
      )}
    </SidePanel>
  );
}
