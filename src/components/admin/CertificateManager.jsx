import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { supabase, supabaseUrl, supabaseAnonKey } from '../../services/supabase';
import { PROGRAMS } from '../../config/programs';
import CertificateTemplate from '../student/CertificateTemplate';
import { Segmented, SelectMenu } from '../common/Picker';
import { PageHead, Toolbar, TableCard, Modal } from '../staff/ui';
import { BTN, BTN_SM, SEARCH, THEAD, dateLong } from '../staff/styles';

// Registrar: students who finished their final exam and have no certificate
// yet, and every certificate issued. Issuing calls issue-certificate.

const short = (p) => PROGRAMS[p]?.shortName || String(p || '').toUpperCase();

export default function CertificateManager() {
  const [tab, setTab] = useState('ready');
  const [issued, setIssued] = useState([]);
  const [ready, setReady] = useState([]);
  const [loading, setLoading] = useState(true);
  const [program, setProgram] = useState('all');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null);
  const [preview, setPreview] = useState(null);

  const load = useCallback(async () => {
    const [certs, exams] = await Promise.all([
      supabase.from('certificates').select('*').order('issued_at', { ascending: false }),
      supabase.from('test_attempts').select('student_id, program_id, percentage, completed_at').eq('type', 'final_exam').eq('status', 'completed'),
    ]);
    if (certs.error) toast.error('Could not load certificates');
    const all = certs.data || [];
    setIssued(all);
    const have = new Set(all.map((c) => `${c.student_id}_${c.program_id}`));
    // Latest completed final per student and program, without a certificate.
    const latest = {};
    (exams.data || []).forEach((e) => {
      const k = `${e.student_id}_${e.program_id}`;
      if (have.has(k)) return;
      if (!latest[k] || new Date(e.completed_at) > new Date(latest[k].completed_at)) latest[k] = e;
    });
    const rows = Object.values(latest);
    const ids = [...new Set(rows.map((r) => r.student_id))];
    const { data: people } = ids.length
      ? await supabase.from('students').select('auth_user_id, full_name, email').in('auth_user_id', ids)
      : { data: [] };
    const byAuth = Object.fromEntries((people || []).map((p) => [p.auth_user_id, p]));
    setReady(rows.map((r) => ({ ...r, name: byAuth[r.student_id]?.full_name || 'Unknown', email: byAuth[r.student_id]?.email || '' })));
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const issue = async (r) => {
    const key = `${r.student_id}_${r.program_id}`;
    setBusy(key);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${supabaseUrl}/functions/v1/issue-certificate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}`, apikey: supabaseAnonKey },
        body: JSON.stringify({ studentId: r.student_id, programId: r.program_id }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Could not issue the certificate');
      toast.success(`Certificate issued to ${r.name}`);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  };

  const t = q.trim().toLowerCase();
  const byProgram = (p) => program === 'all' || p === program;
  const readyShown = ready.filter((r) => byProgram(r.program_id) && (!t || r.name.toLowerCase().includes(t) || r.email.toLowerCase().includes(t)));
  const issuedShown = issued.filter((c) => byProgram(c.program_id) && (!t || c.student_name?.toLowerCase().includes(t) || c.verification_code?.toLowerCase().includes(t)));

  return (
    <>
      <PageHead title="Certificates" sub={loading ? '' : `${ready.length} ready to issue · ${issued.length} issued`} />
      <Toolbar>
        <Segmented size="sm" value={tab} onChange={setTab} ariaLabel="Show"
          options={[{ value: 'ready', label: `Ready to issue${ready.length ? ` · ${ready.length}` : ''}` }, { value: 'issued', label: `Issued · ${issued.length}` }]} />
        <SelectMenu size="sm" value={program} onChange={setProgram} ariaLabel="Program" className="w-40"
          options={[{ value: 'all', label: 'All programs' }, ...Object.values(PROGRAMS).map((p) => ({ value: p.id, label: p.shortName }))]} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'ready' ? 'Search name or email' : 'Search name or verification code'} className={`${SEARCH} ml-auto`} />
      </Toolbar>

      {tab === 'ready' ? (
        <TableCard loading={loading} empty={!readyShown.length} emptyText="No one is waiting. Students appear here once they finish their final exam.">
          <table className="w-full min-w-[620px] text-sm">
            <thead className={THEAD}>
              <tr><th className="px-5 py-2.5">Student</th><th className="px-3">Program</th><th className="px-3">Final exam</th><th className="px-3">Finished</th><th className="px-5" /></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {readyShown.map((r) => {
                const key = `${r.student_id}_${r.program_id}`;
                return (
                  <tr key={key}>
                    <td className="px-5 py-3"><div className="font-medium">{r.name}</div><div className="text-xs text-gray-500">{r.email}</div></td>
                    <td className="px-3">{short(r.program_id)}</td>
                    <td className="px-3 tabular-nums">{r.percentage != null ? `${Number(r.percentage).toFixed(0)}%` : '–'}</td>
                    <td className="px-3 text-gray-500">{dateLong(r.completed_at)}</td>
                    <td className="px-5 text-right"><button className={BTN} disabled={busy === key} onClick={() => issue(r)}>{busy === key ? 'Issuing…' : 'Issue'}</button></td>
                  </tr>
                );
              })}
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
