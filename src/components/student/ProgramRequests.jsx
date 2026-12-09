import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import * as M from '../../design/mashq';
import { supabase } from '../../services/supabase';
import { getAllPrograms } from '../../config/programs';

// A current student asks for another program. The registrar reviews it like
// an application; once approved the student pays from here.

const LEVELS = [{ value: 'basic', label: 'Basic' }, { value: 'intermediate', label: 'Intermediate' }, { value: 'advanced', label: 'Advanced' }];
const fmt = (s) => new Date(s).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' });

/** Ruled list of the student's program requests. */
export function RequestList({ requests, email }) {
  if (!requests.length) return null;
  const name = (id) => getAllPrograms().find((p) => p.id === id)?.name || id;
  return (
    <div className="mb-6">
      <h2 className={`${M.HEADING} text-sm`}>Program requests</h2>
      <ul className="mt-2 border-t border-[var(--mq-rule)]">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-[var(--mq-rule)] py-3 text-sm">
            <span className="text-[var(--mq-ink)]">{name(r.program)}</span>
            {r.status === 'pending' && <span className="text-[var(--mq-ink-faint)]">Asked {fmt(r.submitted_at || r.created_at)}. Waiting for the registrar.</span>}
            {r.status === 'approved' && (
              <span className="flex items-baseline gap-3">
                <span className="text-[var(--mq-ink-soft)]">Approved</span>
                <Link to={`/payment?email=${encodeURIComponent(email)}&program=${encodeURIComponent(r.program)}`} className="font-medium text-[var(--mq-accent)] hover:text-[var(--mq-accent-deep)] mashq-focus">
                  Pay and enrol
                </Link>
              </span>
            )}
            {r.status === 'rejected' && (
              <span className="text-[var(--mq-ink-faint)]">Not approved{r.rejection_reason ? `: ${r.rejection_reason}` : '.'}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Choice({ value, onChange, options, name }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2" role="radiogroup" aria-label={name}>
      {options.map((o) => (
        <label key={String(o.value)} className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--mq-ink)]">
          <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} className="h-4 w-4 accent-[var(--mq-accent)]" />
          {o.label}
        </label>
      ))}
    </div>
  );
}

/** The request form, in a window. */
export function RequestProgramModal({ enrolledPrograms, requests, onClose, onSent }) {
  const taken = new Set([...enrolledPrograms, ...(requests || []).filter((r) => r.status === 'pending' || r.status === 'approved').map((r) => r.program)]);
  const programs = getAllPrograms();
  const firstFree = programs.find((p) => !taken.has(p.id))?.id || '';
  const [program, setProgram] = useState(firstFree);
  const [quran, setQuran] = useState(null);
  const [tajweed, setTajweed] = useState('');
  const [arabic, setArabic] = useState(null);
  const [arabicLevel, setArabicLevel] = useState('');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);

  const ready = program && quran !== null && arabic !== null && (!quran || tajweed) && (!arabic || arabicLevel);

  const send = async () => {
    if (!ready) { toast.error('Answer each question first'); return; }
    setBusy(true);
    const { error } = await supabase.rpc('request_program', {
      p_program: program, p_can_read_quran: quran, p_tajweed_level: quran ? tajweed : null,
      p_has_studied_arabic: arabic, p_arabic_level: arabic ? arabicLevel : null, p_motivation: why,
    });
    setBusy(false);
    if (error) { toast.error(error.message || 'Could not send the request'); return; }
    toast.success('Request sent. The registrar will email you.');
    onSent();
  };

  return (
    <div className={M.MODAL_SCRIM} onMouseDown={onClose}>
      <div className={M.MODAL_PANEL} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Ask for another program">
        <div className={M.MODAL_HEADER}>
          <h2 className={M.HEADING}>Ask for another program</h2>
          <button onClick={onClose} aria-label="Close" className="-mr-1.5 rounded p-1.5 text-[var(--mq-ink-faint)] hover:text-[var(--mq-ink)] mashq-focus"><X className="h-4 w-4" /></button>
        </div>

        <div className="space-y-6 px-5 py-5">
          <p className="text-sm text-[var(--mq-ink-soft)]">
            The registrar reviews each request. If it is approved, you pay from your portal and the new program starts. Your name, contact details and class times come from your account.
          </p>

          <fieldset>
            <legend className={M.LABEL}>Program</legend>
            <ul className="border-t border-[var(--mq-rule)]">
              {programs.map((p) => {
                const off = taken.has(p.id);
                return (
                  <li key={p.id} className="border-b border-[var(--mq-rule)]">
                    <label className={`flex items-start gap-3 py-3 ${off ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
                      <input type="radio" name="program" disabled={off} checked={program === p.id} onChange={() => setProgram(p.id)} className="mt-0.5 h-4 w-4 accent-[var(--mq-accent)]" />
                      <span className="text-sm">
                        <span className="font-medium text-[var(--mq-ink)]">{p.name}</span>
                        <span className="block text-[var(--mq-ink-faint)]">
                          {off ? (enrolledPrograms.includes(p.id) ? 'You are enrolled' : 'Already asked') : p.duration?.display}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>

          <div>
            <p className={M.LABEL}>Can you read the Qur'an?</p>
            <Choice name="quran" value={quran} onChange={setQuran} options={[{ value: true, label: 'Yes' }, { value: false, label: 'No' }]} />
            {quran && (
              <div className="mt-3">
                <p className="mb-1.5 text-sm text-[var(--mq-ink-soft)]">Tajwīd level</p>
                <Choice name="tajweed" value={tajweed} onChange={setTajweed} options={LEVELS} />
              </div>
            )}
          </div>

          <div>
            <p className={M.LABEL}>Have you studied Arabic before?</p>
            <Choice name="arabic" value={arabic} onChange={setArabic} options={[{ value: true, label: 'Yes' }, { value: false, label: 'No' }]} />
            {arabic && (
              <div className="mt-3">
                <p className="mb-1.5 text-sm text-[var(--mq-ink-soft)]">Arabic level</p>
                <Choice name="arabicLevel" value={arabicLevel} onChange={setArabicLevel} options={LEVELS} />
              </div>
            )}
          </div>

          <label className="block">
            <span className={M.LABEL}>Why this program? <span className="font-normal text-[var(--mq-ink-faint)]">Optional</span></span>
            <textarea value={why} onChange={(e) => setWhy(e.target.value)} rows={3} maxLength={4000} className={M.TEXTAREA} />
          </label>
        </div>

        <div className={M.MODAL_FOOTER}>
          <button onClick={onClose} className={M.BTN_SECONDARY}>Cancel</button>
          <button onClick={send} disabled={busy || !program || !ready} className={M.BTN_PRIMARY}>{busy ? 'Sending…' : 'Send request'}</button>
        </div>
      </div>
    </div>
  );
}
