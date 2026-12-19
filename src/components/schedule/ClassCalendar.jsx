import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, CalendarPlus, Copy, ExternalLink } from 'lucide-react';
import { supabase } from '../../services/supabase';
import { joinUrl, mondayOf, loadClassBlocks, useCalendarFeed } from '../../services/classCalendar';
import { PROGRAMS } from '../../config/programs';
import { SelectMenu } from '../common/Picker';
import { Modal, Pill } from '../staff/ui';
import ChangeClassButton from './ChangeClassButton';
import { nzHoliday } from '../../services/nzHolidays';
import { BTN, BTN_2, BTN_SM, CARD, INPUT, LABEL } from '../staff/styles';
import { LIVE, useLive } from '../../services/live';

// Week view of classes from the class_events RPC (dates worked out from the
// timetable in the database). Classes with the same teacher and start time
// show as one block (a group). Times are in the viewer's own time zone.

const DAY = 86400000;
const HOUR_PX = 48;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TYPE = { main: 'Main class', short: 'Short class', makeup: 'Makeup class' };
const short = (p) => PROGRAMS[p]?.shortName || p;
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const clock = (d) => d.toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
const hourLabel = (h) => `${h % 12 || 12} ${h >= 12 ? 'pm' : 'am'}`;

// Side-by-side columns for blocks that overlap on the same day.
function layout(blocks) {
  const out = [];
  let cluster = [];
  let clusterEnd = 0;
  const flush = () => {
    const lanes = [];
    cluster.forEach((b) => {
      let lane = lanes.findIndex((end) => end <= b.start.getTime());
      if (lane === -1) { lane = lanes.length; lanes.push(0); }
      lanes[lane] = b.end.getTime();
      out.push({ ...b, lane });
    });
    out.slice(out.length - cluster.length).forEach((b) => { b.lanes = lanes.length; });
    cluster = [];
  };
  blocks.forEach((b) => {
    if (cluster.length && b.start.getTime() >= clusterEnd) flush();
    cluster.push(b);
    clusterEnd = Math.max(clusterEnd, b.end.getTime());
  });
  if (cluster.length) flush();
  return out;
}

/**
 * scope: 'admin' (every class, teacher filter, names of teacher and student),
 * 'teacher' (own students) or 'student' (own classes).
 */
export default function ClassCalendar({ scope = 'admin', teachers = [] }) {
  const [monday, setMonday] = useState(() => mondayOf(new Date()));
  const [blocks, setBlocks] = useState(null);
  const [teacher, setTeacher] = useState('');
  const [open, setOpen] = useState(null);

  const load = useCallback(async (silent = false) => {
    if (silent !== true) setBlocks(null);
    try {
      setBlocks(await loadClassBlocks(monday, new Date(monday.getTime() + 7 * DAY)));
    } catch (e) {
      console.error(e);
      toast.error('Could not load classes');
      setBlocks([]);
    }
  }, [monday]);
  useEffect(() => { load(); }, [load]);
  useLive(LIVE.classes, () => load(true));

  const shown = useMemo(() => (blocks || []).filter((b) => !teacher || b.teacherId === teacher), [blocks, teacher]);
  const [fromH, toH] = useMemo(() => {
    if (!shown.length) return [8, 18];
    const lo = Math.min(...shown.map((b) => b.start.getHours()));
    const hi = Math.max(...shown.map((b) => b.end.getHours() + (b.end.getMinutes() ? 1 : 0)));
    return [Math.min(lo, 9), Math.max(hi, lo + 6, 17)];
  }, [shown]);
  const hours = Array.from({ length: toH - fromH }, (_, i) => fromH + i);
  const today = new Date();
  const days = DAYS.map((label, i) => {
    const d = new Date(monday.getTime() + i * DAY + 3 * 3600000); // noon-ish guard for DST
    d.setHours(0, 0, 0, 0);
    return { label, date: d, blocks: layout(shown.filter((b) => b.start.toDateString() === d.toDateString())) };
  });
  const isThisWeek = mondayOf(today).getTime() === monday.getTime();
  const range = `${days[0].date.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' })} – ${days[6].date.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const teacherOptions = [{ value: '', label: 'All teachers' }, ...teachers.map((t) => ({ value: t.id, label: t.full_name }))];
  const move = (n) => setMonday((m) => mondayOf(new Date(m.getTime() + n * 7 * DAY + 3 * 3600000)));

  return (
    <div className={`${CARD} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <button className={BTN_SM} onClick={() => move(-1)} aria-label="Previous week"><ChevronLeft className="h-4 w-4" /></button>
          <button className={BTN_SM} onClick={() => move(1)} aria-label="Next week"><ChevronRight className="h-4 w-4" /></button>
          {!isThisWeek && <button className={BTN_SM} onClick={() => setMonday(mondayOf(new Date()))}>This week</button>}
          <span className="ml-1 text-sm font-medium">{range}</span>
        </div>
        <div className="flex items-center gap-2">
          {scope === 'admin' && teachers.length > 0 && (
            <SelectMenu size="sm" value={teacher} onChange={setTeacher} options={teacherOptions} className="w-52" />
          )}
          <span className="text-xs text-gray-500">{blocks ? `${shown.reduce((n, b) => n + b.rows.length, 0)} classes` : ''} · times in {tz()}</span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="grid min-w-[760px]" style={{ gridTemplateColumns: '56px repeat(7, minmax(0, 1fr))' }}>
          <div className="border-b border-gray-100 bg-gray-50" />
          {days.map((d) => {
            const on = d.date.toDateString() === today.toDateString();
            const holiday = nzHoliday(d.date);
            return (
              <div key={d.label} className={`border-b border-l border-gray-100 bg-gray-50 px-2 py-2 text-xs ${on ? 'font-semibold text-wine-700' : 'text-gray-500'}`}>
                {d.label} {d.date.getDate()}
                {holiday && <span className="mt-1 block truncate rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800" title={`NZ public holiday: ${holiday}`}>{holiday}</span>}
              </div>
            );
          })}
          <div className="relative" style={{ height: hours.length * HOUR_PX }}>
            {hours.map((h, i) => (
              <span key={h} className="absolute right-2 text-[11px] text-gray-400" style={{ top: i * HOUR_PX + 2 }}>{hourLabel(h)}</span>
            ))}
          </div>
          {days.map((d) => (
            <div key={d.label} className="relative border-l border-gray-100" style={{ height: hours.length * HOUR_PX }}>
              {hours.map((h, i) => <div key={h} className="absolute inset-x-0 border-t border-gray-100" style={{ top: i * HOUR_PX }} />)}
              {d.blocks.map((b) => {
                const top = ((b.start.getHours() - fromH) * 60 + b.start.getMinutes()) / 60 * HOUR_PX;
                const height = Math.max(b.minutes / 60 * HOUR_PX - 2, 20);
                const width = 100 / b.lanes;
                const tone = b.cancelled ? 'border border-dashed border-gray-300 bg-white text-gray-400 line-through'
                  : b.done ? 'border border-gray-200 bg-gray-100 text-gray-500'
                    : b.type === 'main' ? 'bg-wine-700 text-white'
                      : b.type === 'makeup' ? 'border border-dashed border-wine-400 bg-white text-wine-800'
                        : 'border border-wine-200 bg-wine-50 text-wine-900';
                const name = b.rows.length > 1 ? `${b.programs.map(short).join(', ')} · ${b.rows.length} students`
                  : scope === 'student' ? `${short(b.programs[0])} ${b.type}` : b.rows[0].student_name;
                return (
                  <button key={b.key} onClick={() => setOpen(b)} title={name}
                    className={`absolute overflow-hidden rounded px-1.5 py-1 text-left text-[11px] leading-tight hover:ring-2 hover:ring-wine-300 ${tone}`}
                    style={{ top: top + 1, height, left: `calc(${b.lane * width}% + 2px)`, width: `calc(${width}% - 4px)` }}>
                    <span className="block truncate font-medium">{name}</span>
                    <span className="block truncate opacity-80">{clock(b.start)}{scope === 'admin' && b.teacher ? ` · ${b.teacher}` : ''}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {blocks === null && <p className="border-t border-gray-100 px-4 py-3 text-sm text-gray-500">Loading…</p>}
      {blocks && !shown.length && <p className="border-t border-gray-100 px-4 py-3 text-sm text-gray-500">No classes this week.</p>}

      {open && <ClassDetail block={open} scope={scope} onClose={() => setOpen(null)} onMoved={() => { setOpen(null); load(); }} />}
    </div>
  );
}

function ClassDetail({ block: b, scope, onClose, onMoved }) {
  const movable = (r) => r.status === 'scheduled' && (r.class_type === 'main' || r.class_type === 'short') && b.start > new Date();
  const when = b.start.toLocaleString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
  const copy = async () => {
    try { await navigator.clipboard.writeText(b.link); toast.success('Link copied'); } catch { toast.error('Could not copy'); }
  };
  return (
    <Modal title={`${b.programs.map(short).join(', ')} ${TYPE[b.type]?.toLowerCase() || 'class'}`} sub={`${when} · ${b.minutes} min`} onClose={onClose}
      footer={b.link ? (
        <>
          <button className={BTN_2} onClick={copy}><Copy className="h-4 w-4" />Copy link</button>
          <a className={BTN} href={joinUrl(b.link)} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" />Join</a>
        </>
      ) : <button className={BTN_2} onClick={onClose}>Close</button>}>
      {scope !== 'teacher' && b.teacher && <p><span className="text-gray-500">Teacher:</span> {b.teacher}</p>}
      {scope !== 'student' && (
        <div>
          <span className={LABEL}>{b.rows.length > 1 ? `${b.rows.length} students` : 'Student'}</span>
          <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
            {b.rows.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span>{r.student_name} <span className="text-gray-500">· {short(r.program)} week {r.week}</span></span>
                <span className="flex items-center gap-2">
                  {r.status === 'completed' ? <Pill tone="green">Done</Pill> : r.status === 'cancelled' ? <Pill tone="red">Cancelled</Pill> : <Pill>Scheduled</Pill>}
                  {movable(r) && <ChangeClassButton mode="move" studentId={r.student_id} program={r.program} scheduleId={r.id} label="Move" className={BTN_SM} icon={false} onDone={onMoved} />}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {scope === 'student' && <p><span className="text-gray-500">Week:</span> {b.rows[0].week}</p>}
      {!b.link && <p className="text-gray-500">No class link yet.</p>}
    </Modal>
  );
}

export function SubscribeButton({ label = 'Add to my calendar', className = BTN_2 }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}><CalendarPlus className="h-4 w-4" />{label}</button>
      {open && <SubscribeModal onClose={() => setOpen(false)} />}
    </>
  );
}

export function SubscribeModal({ onClose }) {
  const feed = useCalendarFeed();
  const { get } = feed;
  useEffect(() => { get(); }, [get]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(feed.url); toast.success('Link copied'); } catch { toast.error('Could not copy'); }
  };
  return (
    <Modal title="Add classes to your calendar" sub="Your classes appear in Google, Apple or Outlook calendar and update on their own when times change." onClose={onClose}
      footer={<button className={BTN_2} onClick={onClose}>Done</button>}>
      {!feed.url ? <p className="text-gray-500">Loading…</p> : (
        <>
          <div className="flex flex-wrap gap-2">
            <a className={BTN} href={feed.google} target="_blank" rel="noreferrer">Google Calendar</a>
            <a className={BTN_2} href={feed.webcal}>Apple or Outlook</a>
          </div>
          <div>
            <span className={LABEL}>Or copy the link into any calendar app (Add calendar → From URL)</span>
            <div className="flex gap-2">
              <input readOnly value={feed.url} className={`${INPUT} font-mono text-xs`} onFocus={(e) => e.target.select()} />
              <button className={BTN_2} onClick={copy}><Copy className="h-4 w-4" /></button>
            </div>
          </div>
          <p className="text-xs text-gray-500">
            Keep this link private: anyone with it can see your classes. Calendar apps refresh every few hours.{' '}
            <button className="text-wine-700 hover:underline" onClick={() => get(true)}>Make a new link</button> if it has been shared.
          </p>
        </>
      )}
    </Modal>
  );
}

/**
 * A teacher's standing class link. teacherId is set when an admin edits
 * another teacher; without it the signed-in teacher edits their own.
 */
export function ClassLinkCard({ teacherId = null, value = '', onSaved, compact = false }) {
  const [link, setLink] = useState(value || '');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setLink(value || ''); }, [value]);
  const save = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('set_meeting_link', { p_link: link, p_teacher: teacherId });
    setBusy(false);
    if (error) { toast.error('Could not save the link'); return; }
    toast.success(data ? `Saved. ${data} upcoming classes use it.` : 'Saved');
    onSaved?.(link.trim() && !/^https?:\/\//i.test(link.trim()) ? `https://${link.trim()}` : link.trim());
  };
  const body = (
    <>
      <div className="flex gap-2">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://zoom.us/j/..." className={INPUT} />
        <button className={BTN} disabled={busy || link.trim() === (value || '')} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
      <p className="mt-1.5 text-xs text-gray-500">One link for all classes (Zoom, Google Meet, Teams…). Students see it on their classes and in their calendars.</p>
    </>
  );
  if (compact) return <div><span className={LABEL}>Class link</span>{body}</div>;
  return (
    <div className={`${CARD} p-5`}>
      <h2 className="font-medium">Class link</h2>
      <div className="mt-3">{body}</div>
    </div>
  );
}
