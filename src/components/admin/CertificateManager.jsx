import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../../services/supabase';
import { PROGRAMS } from '../../config/programs';
import CertificateTemplate from '../student/CertificateTemplate';
import { Segmented, SelectMenu } from '../common/Picker';
import { PageHead, Toolbar, TableCard, Modal } from '../staff/ui';
import { BTN_SM, SEARCH, THEAD, dateLong } from '../staff/styles';

// Certificates are issued automatically (certificate_progress in the database)
// once a student has finished every lesson item in their plan and passed the
// tests. This page lists them, and the students who passed the tests but still
// have lesson items to finish. Loading it issues any that are due.

const short = (p) => PROGRAMS[p]?.shortName || String(p || '').toUpperCase();

export default function CertificateManager() {
  const [tab, setTab] = useState('issued');
  const [issued, setIssued] = useState([]);
  const [waiting, setWaiting] = useState([]);
  const [loading, setLoading] = useState(true);
  const [program, setProgram] = useState('all');
  const [q, setQ] = useState('');
  const [preview, setPreview] = useState(null);

  const load = useCallback(async () => {
    const [certs, passed] = await Promise.all([
      supabase.from('certificates').select('*').order('issued_at', { ascending: false }),
      supabase.from('student_program_results').select('student_id, program_id, weighted_total').eq('status', 'passed'),
    ]);
    if (certs.error) toast.error('Could not load certificates');
    const have = new Set((certs.data || []).map((c) => `${c.student_id}_${c.program_id}`));
    const open = (passed.data || []).filter((r) => !have.has(`${r.student_id}_${r.program_id}`));

    // Check each: issues the certificate if every lesson item is done.
    const checked = await Promise.all(open.map(async (r) => {
      const { data, error } = await supabase.rpc('check_certificate', { p_user: r.student_id, p_program: r.program_id });
      return { ...r, ...(error ? {} : data) };
    }));
    const fresh = checked.filter((r) => r.issued);
    const rest = checked.filter((r) => !r.issued);
    const ids = [...new Set(rest.map((r) => r.student_id))];
    const { data: people } = ids.length
      ? await supabase.from('students').select('auth_user_id, full_name, email').in('auth_user_id', ids)
      : { data: [] };
    const byAuth = Object.fromEntries((people || []).map((p) => [p.auth_user_id, p]));
    setWaiting(rest.map((r) => ({ ...r, name: byAuth[r.student_id]?.full_name || 'Unknown', email: byAuth[r.student_id]?.email || '' })));
    setIssued([...fresh.map((r) => r.certificate), ...(certs.data || [])].filter(Boolean));
    if (fresh.length) toast.success(`${fresh.length} certificate${fresh.length === 1 ? '' : 's'} issued`);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const t = q.trim().toLowerCase();
  const byProgram = (p) => program === 'all' || p === program;
  const waitingShown = waiting.filter((r) => byProgram(r.program_id) && (!t || r.name.toLowerCase().includes(t) || r.email.toLowerCase().includes(t)));
  const issuedShown = issued.filter((c) => byProgram(c.program_id) && (!t || c.student_name?.toLowerCase().includes(t) || c.verification_code?.toLowerCase().includes(t)));

  return (
    <>
      <PageHead title="Certificates" sub={loading ? '' : `${issued.length} issued · issued automatically when a student finishes every lesson item and passes the tests`} />
      <Toolbar>
        <Segmented size="sm" value={tab} onChange={setTab} ariaLabel="Show"
          options={[{ value: 'issued', label: `Issued · ${issued.length}` }, { value: 'waiting', label: `Lessons unfinished${waiting.length ? ` · ${waiting.length}` : ''}` }]} />
        <SelectMenu size="sm" value={program} onChange={setProgram} ariaLabel="Program" className="w-40"
          options={[{ value: 'all', label: 'All programs' }, ...Object.values(PROGRAMS).map((p) => ({ value: p.id, label: p.shortName }))]} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'waiting' ? 'Search name or email' : 'Search name or verification code'} className={`${SEARCH} ml-auto`} />
      </Toolbar>

      {tab === 'waiting' ? (
        <TableCard loading={loading} empty={!waitingShown.length} emptyText="No one. Students appear here when they have passed the tests but still have lesson items to finish.">
          <table className="w-full min-w-[620px] text-sm">
            <thead className={THEAD}>
              <tr><th className="px-5 py-2.5">Student</th><th className="px-3">Program</th><th className="px-3">Tests</th><th className="px-5 text-right">Lesson items done</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {waitingShown.map((r) => (
                <tr key={`${r.student_id}_${r.program_id}`}>
                  <td className="px-5 py-3"><div className="font-medium">{r.name}</div><div className="text-xs text-gray-500">{r.email}</div></td>
                  <td className="px-3">{short(r.program_id)}</td>
                  <td className="px-3 tabular-nums">Passed · {r.weighted_total != null ? `${Number(r.weighted_total).toFixed(0)}%` : '–'}</td>
                  <td className="px-5 text-right tabular-nums">{r.lessons_total != null ? `${r.lessons_done} of ${r.lessons_total}` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      ) : (
        <TableCard loading={loading} empty={!issuedShown.length} emptyText="No certificates.">
          <table className="w-full min-w-[680px] text-sm">
            <thead className={THEAD}>
              <tr><th className="px-5 py-2.5">Student</th><th className="px-3">Program</th><th className="px-3">Score</th><th className="px-3">Issued</th><th className="px-3">Verification</th><th className="px-5" /></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {issuedShown.map((c) => (
                <tr key={c.id}>
                  <td className="px-5 py-3 font-medium">{c.student_name}</td>
                  <td className="px-3">{short(c.program_id)}</td>
                  <td className="px-3 tabular-nums">{c.weighted_total != null ? `${Number(c.weighted_total).toFixed(1)}%` : '–'}</td>
                  <td className="px-3 text-gray-500">{dateLong(c.issued_at)}</td>
                  <td className="px-3 font-mono text-xs text-gray-500">{c.verification_code}</td>
                  <td className="px-5 text-right"><button className={BTN_SM} onClick={() => setPreview(c)}>Preview</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}

      {preview && (
        <Modal wide="xl" title={preview.student_name} sub={`${short(preview.program_id)} certificate`} onClose={() => setPreview(null)}>
          <div className="overflow-x-auto"><CertificateTemplate certificate={preview} /></div>
        </Modal>
      )}
    </>
  );
}
