import { useState } from 'react';
import { toast } from 'sonner';
import { Check } from 'lucide-react';
import { auth } from '../../../services/supabase';
import { getProgramName } from '../../../config/programs';
import { RequestList } from '../ProgramRequests';
import * as M from '../../../design/mashq';
import PhoneScreen, { Caption, Group, Row } from './PhoneScreen';

const standalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);

const initialsOf = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'S';

/** The Me tab: profile, learning, app, log out. */
export function MeList({ student, programLabel, certCount, adult, onOpen, onClassTimes, onAdab, absenceNews = 0, onLogout }) {
  return (
    <div className="-mx-4 sm:-mx-6">
      <button type="button" onClick={() => onOpen('settings')}
        className="flex w-full items-center gap-3 border-y border-[var(--mq-rule)] bg-white px-4 py-4 text-left active:bg-[var(--mq-paper-tint)] mashq-focus">
        <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-[var(--mq-accent)] text-lg font-semibold text-white">{initialsOf(student?.full_name)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{student?.full_name || 'Student'}</span>
          {student?.student_id && <span className="block text-xs text-[var(--mq-ink-faint)]">Student ID {student.student_id}</span>}
        </span>
      </button>

      <Caption>Learning</Caption>
      <Group>
        <Row label="My programs" value={programLabel} onClick={() => onOpen('programs')} />
        <Row label="Class times" sub="When you can attend" onClick={onClassTimes} />
        <Row label="Class changes" sub={absenceNews ? `${absenceNews} new` : 'Reschedule a class or request an absence'} onClick={() => onOpen('absences')} />
        <Row label="Certificates" value={certCount || null} onClick={() => onOpen('certificates')} />
        <Row label="Ādāb of the student" onClick={onAdab} />
      </Group>

      <Caption>App</Caption>
      <Group>
        <Row label="Settings" onClick={() => onOpen('settings')} />
        {!standalone() && <Row label="Add to home screen" onClick={() => onOpen('install')} />}
        {adult && <Row label="Refer a friend" onClick={() => onOpen('referrals')} />}
        <Row label="Help on WhatsApp" href="https://wa.me/message" external />
      </Group>

      <div className="mt-6 border-y border-[var(--mq-rule)] bg-white">
        <Row label="Log out" onClick={onLogout} danger />
      </div>
    </div>
  );
}

/** Settings: name and phone; email and ID shown; password by email link; billing. */
export function SettingsPage({ student, form, setForm, saving, onSave, onBack, onBilling, billingBusy }) {
  const [sent, setSent] = useState(false);
  const resetPassword = async () => {
    const { error } = await auth.resetPassword(student.email);
    if (error) { toast.error('Could not send the email'); return; }
    setSent(true);
    toast.success('Check your email for a link to set a new password');
  };
  const field = 'block w-full bg-transparent text-[15px] text-[var(--mq-ink)] focus:outline-none';
  return (
    <PhoneScreen title="Settings" onBack={onBack}
      action={<button onClick={onSave} disabled={saving} className="px-3 py-2 text-[15px] font-semibold text-[var(--mq-accent)] disabled:opacity-50 mashq-focus">{saving ? 'Saving…' : 'Save'}</button>}>
      <Caption>Profile</Caption>
      <Group>
        <label className="block px-4 py-2.5">
          <span className="block text-[11px] text-[var(--mq-ink-faint)]">Full name</span>
          <input className={field} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} autoComplete="name" />
        </label>
        <label className="block px-4 py-2.5">
          <span className="block text-[11px] text-[var(--mq-ink-faint)]">Phone</span>
          <input className={field} type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+64 21 123 4567" autoComplete="tel" />
        </label>
        <div className="px-4 py-2.5">
          <span className="block text-[11px] text-[var(--mq-ink-faint)]">Email · ask the office to change it</span>
          <span className="block truncate text-[15px] text-[var(--mq-ink-soft)]">{student?.email}</span>
        </div>
        {student?.student_id && (
          <div className="px-4 py-2.5">
            <span className="block text-[11px] text-[var(--mq-ink-faint)]">Student ID</span>
            <span className="block text-[15px] text-[var(--mq-ink-soft)]">{student.student_id}</span>
          </div>
        )}
      </Group>

      <Caption>Account</Caption>
      <Group>
        <Row label="Change password" sub={sent ? 'Email sent. Open the link in it.' : 'We email you a link'} onClick={sent ? undefined : resetPassword} />
        {student?.stripe_customer_id && (
          <Row label={billingBusy ? 'Opening…' : 'Billing'} sub="Subscription, invoices and card" onClick={billingBusy ? undefined : onBilling} />
        )}
      </Group>
    </PhoneScreen>
  );
}

/** My programs: enrolments (tap to switch), open requests, ask for another. */
export function ProgramsPage({ enrollments, activeProgram, onSwitch, requests, email, canAsk, onAsk, onBack }) {
  return (
    <PhoneScreen title="My programs" onBack={onBack}>
      <Caption>Enrolled</Caption>
      {enrollments.length === 0 ? (
        <p className="px-4 py-3 text-sm text-[var(--mq-ink-faint)]">No programs yet.</p>
      ) : (
        <Group>
          {enrollments.map((e) => {
            const on = e.program === activeProgram;
            const active = e.status === 'active';
            return (
              <button key={e.id} type="button" disabled={!active} onClick={() => { onSwitch(e.program); onBack(); }}
                className="flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] active:bg-[var(--mq-paper-tint)] disabled:opacity-60 mashq-focus">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{getProgramName(e.program)}</span>
                  {!active && <span className="block text-xs capitalize text-[var(--mq-ink-faint)]">{e.status}</span>}
                </span>
                {on && active && <Check className="h-5 w-5 flex-none text-[var(--mq-accent)]" />}
              </button>
            );
          })}
        </Group>
      )}
      {requests.length > 0 && (
        <>
          <Caption>Requests</Caption>
          <div className="px-4"><RequestList requests={requests} email={email} /></div>
        </>
      )}
      {canAsk && (
        <div className="px-4 pt-6">
          <button onClick={onAsk} className={`${M.BTN_SECONDARY} w-full justify-center`}>Ask for another program</button>
        </div>
      )}
    </PhoneScreen>
  );
}

export function CertificatesPage({ certificates, onBack }) {
  return (
    <PhoneScreen title="Certificates" onBack={onBack}>
      {certificates.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-[var(--mq-ink-faint)]">You receive a certificate when you finish a program.</p>
      ) : (
        <div className="mt-4"><Group>
          {certificates.map((c) => (
            <Row key={c.id} label={getProgramName(c.program_id) || c.program_id}
              sub={`${c.weighted_total != null ? `${Number(c.weighted_total).toFixed(1)}% · ` : ''}${c.verification_code}`} />
          ))}
        </Group></div>
      )}
    </PhoneScreen>
  );
}

export function InstallPage({ onBack }) {
  return (
    <PhoneScreen title="Add to home screen" onBack={onBack}>
      <p className="px-4 pt-4 text-sm text-[var(--mq-ink-soft)]">The portal then opens like an app, without the browser bar.</p>
      <Caption>iPhone</Caption>
      <Group><Row label="Open in Safari, tap Share, then Add to Home Screen" /></Group>
      <Caption>Android</Caption>
      <Group><Row label="Open in Chrome, tap ⋮, then Install app" /></Group>
    </PhoneScreen>
  );
}
