import { useState } from 'react';
import { toast } from 'sonner';
import { auth } from '../../../services/supabase';
import { PROGRAMS } from '../../../config/programs';
import { ClassLinkCard, SubscribeModal } from '../../schedule/ClassCalendar';
import TeacherHours from '../../schedule/TeacherHours';
import TeacherClassChanges from '../../schedule/TeacherClassChanges';
import useTimeAwayBadge from '../../../hooks/useTimeAwayBadge';
import TeacherLessons from '../TeacherLessons';
import RecordingReview from '../RecordingReview';
import { recordingLabel } from '../../../services/teacherOverview';
import AdabGuide from '../../common/AdabGuide';
import PhoneScreen, { Caption, Group, Row } from '../../student/phone/PhoneScreen';
import { InstallPage } from '../../student/phone/PhoneMe';
import TeacherWeek from './TeacherWeek';
import SignatureCard from '../../common/SignaturePad';

const short = (p) => PROGRAMS[p]?.shortName || p;
const initialsOf = (n = '') => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'T';
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const host = (l) => { try { return new URL(/^https?:\/\//.test(l) ? l : `https://${l}`).host; } catch { return l; } };

/** Teacher Me tab: the week, class link, hours, lessons, Ādāb, settings. */
export function TeacherMe({ teacher, programs, assigned, onTeacher, onSaveProfile, onLogout }) {
  const [page, setPage] = useState(null);
  const toDecide = useTimeAwayBadge('teacher');
  const close = () => setPage(null);
  return (
    <div className="mashq-vars -mx-4 -mt-6">
      <button type="button" onClick={() => setPage('settings')} className="flex w-full items-center gap-3 border-b border-gray-200 bg-white px-4 py-4 text-left active:bg-gray-50">
        <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-wine-700 text-lg font-semibold text-white">{initialsOf(teacher.full_name)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{teacher.full_name}</span>
          <span className="block text-xs text-gray-500">Teacher{teacher.staff_id ? ` · Staff ID ${teacher.staff_id}` : ''}</span>
        </span>
      </button>

      <Caption>Teaching</Caption>
      <Group>
        <Row label="My week" onClick={() => setPage('week')} />
        <Row label="Class link" value={teacher.meeting_link ? host(teacher.meeting_link) : 'Not set'} onClick={() => setPage('link')} />
        <Row label="Weekly hours" onClick={() => setPage('hours')} />
        <Row label="Class changes" sub={toDecide ? `${toDecide} awaiting your decision` : 'Requests, moving a class, leave'} onClick={() => setPage('leave')} />
        <Row label="Lessons" value={programs.map(short).join(', ') || null} onClick={() => setPage('lessons')} />
        <Row label="Ādāb al-Muʿallim" onClick={() => setPage('adab')} />
        <Row label="Signature" sub="For your students’ certificates" onClick={() => setPage('signature')} />
      </Group>

      <Caption>App</Caption>
      <Group>
        <Row label="Settings" onClick={() => setPage('settings')} />
        {!standalone() && <Row label="Add to home screen" onClick={() => setPage('install')} />}
        <Row label="Add classes to my calendar" onClick={() => setPage('subscribe')} />
      </Group>

      <div className="mt-6 border-y border-gray-200 bg-white"><Row label="Log out" onClick={onLogout} danger /></div>

      {page === 'week' && <TeacherWeek onBack={close} />}
      {page === 'link' && (
        <PhoneScreen title="Class link" onBack={close}>
          <div className="p-4"><ClassLinkCard value={teacher.meeting_link} onSaved={(l) => onTeacher({ meeting_link: l })} /></div>
        </PhoneScreen>
      )}
      {page === 'hours' && (
        <PhoneScreen title="Weekly hours" onBack={close}>
          <div className="p-4"><TeacherHours teacher={teacher} onSaved={onTeacher} /></div>
        </PhoneScreen>
      )}
      {page === 'leave' && (
        <PhoneScreen title="Class changes" onBack={close}>
          <div className="p-4"><TeacherClassChanges teacher={teacher} phone /></div>
        </PhoneScreen>
      )}
      {page === 'lessons' && (
        <PhoneScreen title="Lessons" onBack={close}>
          <div className="p-4"><TeacherLessons programs={programs} students={assigned} /></div>
        </PhoneScreen>
      )}
      {page === 'settings' && <TeacherSettings teacher={teacher} onSave={async (v) => { if (await onSaveProfile(v)) close(); }} onBack={close} />}
      {page === 'signature' && (
        <PhoneScreen title="Signature" onBack={close}>
          <div className="p-4"><SignatureCard /></div>
        </PhoneScreen>
      )}
      {page === 'install' && <InstallPage onBack={close} />}
      {page === 'subscribe' && <SubscribeModal onClose={close} />}
      {page === 'adab' && <AdabGuide who="teacher" onClose={close} />}
    </div>
  );
}

function TeacherSettings({ teacher, onSave, onBack }) {
  const [form, setForm] = useState({ full_name: teacher.full_name || '', phone: teacher.phone || '' });
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState(false);
  const field = 'block w-full bg-transparent text-[15px] focus:outline-none';
  const save = async () => { setSaving(true); await onSave(form); setSaving(false); };
  const resetPassword = async () => {
    const { error } = await auth.resetPassword(teacher.email);
    if (error) { toast.error('Could not send the email'); return; }
    setSent(true);
    toast.success('Check your email for a link to set a new password');
  };
  return (
    <PhoneScreen title="Settings" onBack={onBack}
      action={<button onClick={save} disabled={saving} className="px-3 py-2 text-[15px] font-semibold text-wine-700 disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>}>
      <Caption>Profile</Caption>
      <Group>
        <label className="block px-4 py-2.5"><span className="block text-[11px] text-gray-500">Full name</span>
          <input className={field} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} autoComplete="name" /></label>
        <label className="block px-4 py-2.5"><span className="block text-[11px] text-gray-500">Phone</span>
          <input className={field} type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" /></label>
        <div className="px-4 py-2.5"><span className="block text-[11px] text-gray-500">Email · ask the office to change it</span><span className="block truncate text-[15px] text-gray-600">{teacher.email}</span></div>
        {teacher.staff_id && <div className="px-4 py-2.5"><span className="block text-[11px] text-gray-500">Staff ID</span><span className="block text-[15px] text-gray-600">{teacher.staff_id}</span></div>}
      </Group>
      <Caption>Account</Caption>
      <Group>
        <Row label="Change password" sub={sent ? 'Email sent. Open the link in it.' : 'We email you a link'} onClick={sent ? undefined : resetPassword} />
      </Group>
    </PhoneScreen>
  );
}

/**
 * Grade one recitation full screen. Once it is graded (it leaves the
 * waiting list), offers the next one waiting.
 */
export function GradeScreen({ rec, waiting, teacherId, onOpen, onBack }) {
  const stillWaiting = waiting.some((r) => r.id === rec.id);
  const next = waiting.find((r) => r.id !== rec.id);
  return (
    <PhoneScreen title={rec.student?.full_name || 'Student'} onBack={onBack}>
      <p className="px-4 pt-3 text-xs text-gray-500">{short(rec.program_id)} · {recordingLabel(rec)}</p>
      <div className="p-4"><RecordingReview key={rec.id} recId={rec.id} kind={rec.kind} teacherId={teacherId} showTitle={false} /></div>
      {!stillWaiting && (
        <div className="sticky bottom-0 border-t border-gray-200 bg-white px-4 py-3">
          {next ? (
            <button onClick={() => onOpen(next)} className="w-full rounded-lg bg-wine-700 py-2.5 text-sm font-semibold text-white">
              Next: {next.student?.full_name} · {recordingLabel(next)} →
            </button>
          ) : (
            <button onClick={onBack} className="w-full rounded-lg border border-gray-300 py-2.5 text-sm font-medium">All graded. Back to the list</button>
          )}
        </div>
      )}
    </PhoneScreen>
  );
}
