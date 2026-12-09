import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../../services/supabase';
import { PROGRAMS } from '../../config/programs';
import {
  CELL, DAY_NAMES, DAY_SHORT, NZ, allIn, anyIn, availCells, cellsOf, classMinute, inZone, minuteLabel, prefCells, prefsOf, slotsLabel,
} from '../../services/availability';
import { createTimetable } from '../../services/timetable';
import { nzAt, sendClassNotice } from '../../services/classNotice';
import NoticeFields from './NoticeFields';
import { Modal, Pill } from '../staff/ui';
import { BTN, BTN_2, CARD, INPUT, LABEL } from '../staff/styles';

// Place waiting students: choose a teacher and the weekly main and short
// class on the teacher's week, which shows their hours, their classes, groups
// a student can join and the student's preferred times. All times NZ.

const short = (p) => PROGRAMS[p]?.shortName || p;
const mainMinutes = (p) => (p === 'essentials' ? 120 : 60);
const SHORT = 30;
const ROW_PX = 18; // per half hour
const ago = (s) => {
  if (!s) return '';
  const d = Math.floor((Date.now() - new Date(s)) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};
const toTime = (m) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toDay = (m) => DAY_NAMES[Math.floor(m / 1440)];
const inter = (sets) => (sets.length ? new Set([...sets[0]].filter((c) => sets.every((s) => s.has(c)))) : new Set());

export default function PlacementBoard({ people, hasTable, assigned, teacherList, onPlaced, onReschedule }) {
  const [slots, setSlots] = useState(null); // weekly_slots rows
  const [hours, setHours] = useState(null); // teacher_availability rows
  const [sel, setSel] = useState([]); // waiting item keys
  const [teacherId, setTeacherId] = useState('');
  const [matchGender, setMatchGender] = useState(false);
  const [main, setMain] = useState(null); // minute of NZ week
  const [shortAt, setShortAt] = useState(null);
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(async () => {
    const [w, h] = await Promise.all([
      supabase.rpc('weekly_slots'),
      supabase.from('teacher_availability').select('teacher_id, day, start_time, end_time'),
    ]);
    if (w.error || h.error) toast.error('Could not load class times');
    setSlots(w.data || []);
    setHours(h.data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  // Waiting: one item per enrolment without a timetable, oldest first.
  const waiting = useMemo(() => people.flatMap((p) => p.enrollments
    .filter((e) => !hasTable.has(`${p.id}:${e.program}`))
    .map((e) => {
      const prefs = prefsOf(p, e);
      return { key: `${p.id}:${e.program}`, student: p, enrolment: e, program: e.program, prefs, cells: prefCells(prefs) };
    }))
    .sort((a, b) => new Date(a.enrolment.created_at || 0) - new Date(b.enrolment.created_at || 0)), [people, hasTable]);

  useEffect(() => {
    if (!sel.length && waiting.length) setSel([waiting[0].key]);
    if (sel.length && !sel.every((k) => waiting.some((w) => w.key === k))) setSel(waiting.length ? [waiting[0].key] : []);
  }, [waiting, sel]);

  const chosen = waiting.filter((w) => sel.includes(w.key));
  const program = chosen[0]?.program;
  const len = mainMinutes(program);
  const pref = useMemo(() => inter(chosen.map((c) => c.cells)), [chosen]);

  // The chosen students' own classes in their other programs, with any teacher.
  const own = useMemo(() => {
    const ids = new Set(chosen.map((c) => c.student.id));
    const list = (slots || []).filter((s) => ids.has(s.student_id))
      .map((s) => ({ ...s, at: classMinute(s.day_of_week, s.class_time) })).filter((s) => s.at != null);
    const busy = new Set();
    list.forEach((s) => cellsOf(s.at, s.minutes).forEach((c) => busy.add(c)));
    return { list, busy };
  }, [slots, chosen]);

  // Pairs of waiting students in the same program with enough time in common.
  const pairs = useMemo(() => {
    const out = [];
    waiting.forEach((a, i) => waiting.slice(i + 1).forEach((b) => {
      if (a.program !== b.program || a.student.id === b.student.id) return;
      const common = inter([a.cells, b.cells]);
      if (common.size * CELL >= mainMinutes(a.program) * 2) out.push({ a, b, hours: common.size / 2 });
    }));
    return out.sort((x, y) => y.hours - x.hours).slice(0, 3);
  }, [waiting]);

  // Per teacher: hours, busy cells, groups, students and free preferred hours.
  const teacherInfo = useMemo(() => {
    const count = {};
    Object.values(assigned).forEach((a) => { count[a.teacher_id] = (count[a.teacher_id] || 0) + 1; });
    return teacherList.map((t) => {
      const rows = (hours || []).filter((h) => h.teacher_id === t.id);
      const avail = rows.length ? availCells(rows, t.timezone || NZ) : null;
      const mine = (slots || []).filter((s) => s.teacher_id === t.id).map((s) => ({ ...s, at: classMinute(s.day_of_week, s.class_time) })).filter((s) => s.at != null);
      const busy = new Set();
      mine.forEach((s) => cellsOf(s.at, s.minutes).forEach((c) => busy.add(c)));
      const groups = {};
      mine.filter((s) => s.class_type === 'main').forEach((s) => {
        const k = `${s.program}|${s.at}`;
        (groups[k] ||= { program: s.program, at: s.at, minutes: s.minutes, students: [] }).students.push(s);
      });
      Object.values(groups).forEach((g) => {
        // The group's short class: the most common short time of its members.
        const tally = {};
        g.students.forEach((m) => {
          const sh = mine.find((x) => x.student_id === m.student_id && x.program === m.program && x.class_type === 'short');
          if (sh) tally[sh.at] = (tally[sh.at] || 0) + 1;
        });
        const best = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
        g.shortAt = best ? Number(best[0]) : null;
      });
      const free = [...pref].filter((c) => (!avail || avail.has(c)) && !busy.has(c)).length;
      return {
        teacher: t, avail, busy, mine, groups: Object.values(groups), students: count[t.id] || 0,
        weekly: mine.reduce((n, s) => n + s.minutes, 0) / 60, free: free / 2, prefHours: pref.size / 2,
      };
    })
      .filter((x) => !matchGender || !chosen[0]?.student.gender || !x.teacher.gender || x.teacher.gender.toLowerCase() === chosen[0].student.gender.toLowerCase())
      .sort((a, b) => (!!b.avail - !!a.avail) || b.free - a.free || a.students - b.students);
  }, [teacherList, hours, slots, assigned, pref, matchGender, chosen]);

  // Default teacher: the student's current teacher, else the best match.
  useEffect(() => {
    setMain(null); setShortAt(null);
    const current = chosen.length === 1 ? assigned[chosen[0].key]?.teacher_id : null;
    setTeacherId(current || '');
  }, [sel.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const info = teacherInfo.find((x) => x.teacher.id === teacherId) || teacherInfo[0];

  const joinable = (info?.groups || []).filter((g) => g.program === program);
  const groupAt = joinable.find((g) => g.at === main);

  const suggestions = useMemo(() => {
    if (!info || !program) return [];
    const ok = (at, m) => allIn(pref, at, m) && (!info.avail || allIn(info.avail, at, m)) && !anyIn(info.busy, at, m) && !anyIn(own.busy, at, m);
    const out = joinable.filter((g) => allIn(pref, g.at, g.minutes) && g.shortAt != null
      && !anyIn(own.busy, g.at, g.minutes) && !anyIn(own.busy, g.shortAt, SHORT))
      .map((g) => ({
        label: g.students.length > 1 ? `Join ${short(g.program)} group · ${minuteLabel(g.at)} · ${g.students.length} students` : `Join ${g.students[0].student_name} · ${minuteLabel(g.at)}`,
        main: g.at, short: g.shortAt, group: true,
      }));
    const starts = [];
    for (let at = 0; at < 7 * 1440; at += CELL) if (at % 60 === 0 && ok(at, len)) starts.push(at);
    const usedDays = new Set();
    for (const at of starts) {
      const day = Math.floor(at / 1440);
      if (usedDays.has(day)) continue;
      // Short class: another day, same time if possible.
      const others = [];
      for (let d = 1; d < 7; d += 1) {
        const base = ((day + d) % 7) * 1440;
        const same = base + (at % 1440);
        if (ok(same, SHORT)) { others.push(same); break; }
        for (let m = base; m < base + 1440; m += CELL) if (ok(m, SHORT)) { others.push(m); break; }
        if (others.length) break;
      }
      if (!others.length) continue;
      usedDays.add(day);
      out.push({ label: `Main ${minuteLabel(at)} · Short ${minuteLabel(others[0])}`, main: at, short: others[0] });
      if (out.length >= 4) break;
    }
    return out.slice(0, 4);
  }, [info, program, pref, joinable, len, own]);

  const checks = useMemo(() => {
    if (!info || main == null) return [];
    const out = [];
    const test = (name, at, m, isGroup) => {
      if (!isGroup && anyIn(info.busy, at, m)) out.push(`${name} clashes with another class of ${info.teacher.full_name}.`);
      own.list.filter((s) => anyIn(new Set(cellsOf(s.at, s.minutes)), at, m))
        .forEach((s) => out.push(`${name} clashes with ${s.student_name}'s ${short(s.program)} ${s.class_type === 'main' ? 'main' : 'short'} class.`));
      if (info.avail && !allIn(info.avail, at, m)) out.push(`${name} is outside ${info.teacher.full_name}'s hours.`);
      if (pref.size && !allIn(pref, at, m)) out.push(`${name} is outside ${chosen.length > 1 ? 'the students’' : 'the student’s'} preferred times.`);
    };
    test('Main class', main, len, !!groupAt);
    if (shortAt != null) test('Short class', shortAt, SHORT, groupAt && groupAt.shortAt === shortAt);
    return out;
  }, [info, main, shortAt, len, pref, chosen.length, groupAt, own]);

  const pick = (at) => {
    if (main == null || shortAt != null) { setMain(at); setShortAt(null); } else setShortAt(at);
  };

  if (slots === null || hours === null) return <div className={`${CARD} mt-6 p-6 text-sm text-gray-500`}>Loading…</div>;

  return (
    <div className="mt-6 grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className={`${CARD} self-start overflow-hidden`}>
        <p className="border-b border-gray-100 px-4 py-2.5 text-xs font-medium text-gray-500">Waiting · {waiting.length}</p>
        {waiting.length === 0 ? <p className="px-4 py-6 text-sm text-gray-500">Every student has a timetable.</p> : (
          <ul className="max-h-[520px] divide-y divide-gray-100 overflow-y-auto text-sm">
            {waiting.map((w) => {
              const on = sel.includes(w.key);
              return (
                <li key={w.key}>
                  <button onClick={() => setSel([w.key])} className={`block w-full border-l-2 px-4 py-3 text-left ${on ? 'border-wine-700 bg-wine-50/60' : 'border-transparent hover:bg-gray-50'}`}>
                    <span className="font-medium">{w.student.full_name}</span>
                    <span className="block text-xs text-gray-500">{short(w.program)}{w.student.gender ? ` · ${w.student.gender.toLowerCase()}` : ''} · enrolled {ago(w.enrolment.created_at)}</span>
                    <span className="block text-xs text-gray-500">{w.prefs.slots.length ? `Prefers ${slotsLabel(w.prefs.slots, { max: 3 })}` : 'No preferred times'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {pairs.map((p) => (
          <div key={`${p.a.key}|${p.b.key}`} className="border-t border-green-100 bg-green-50 px-4 py-3 text-sm">
            <p className="font-medium text-green-900">{p.a.student.full_name} and {p.b.student.full_name} could start a group</p>
            <p className="text-xs text-green-800">Both {short(p.a.program)}, {p.hours} preferred hours in common.</p>
            <button className="mt-1 text-xs font-medium text-wine-700 hover:underline" onClick={() => setSel([p.a.key, p.b.key])}>Place them together →</button>
          </div>
        ))}
        <button onClick={onReschedule} className="block w-full border-t border-gray-100 px-4 py-3 text-left text-sm text-wine-700 hover:bg-gray-50">Reschedule an existing student →</button>
      </div>

      {chosen.length > 0 && info ? (
        <div className="min-w-0 space-y-5">
          <div className={`${CARD} p-5`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">{chosen.map((c) => c.student.full_name).join(' and ')}</h2>
                <p className="text-sm text-gray-500">{PROGRAMS[program]?.name}{chosen.length === 1 ? ` · ${chosen[0].student.timezone || NZ}${chosen[0].student.gender ? ` · ${chosen[0].student.gender.toLowerCase()}` : ''}` : ' · as a group'}</p>
              </div>
              <div className="max-w-sm text-right text-xs text-gray-500">
                {chosen.map((c) => (
                  <p key={c.key}>
                    {chosen.length > 1 && <span>{c.student.full_name.split(' ')[0]}: </span>}
                    <span className="font-medium text-gray-900">{c.prefs.slots.length ? slotsLabel(c.prefs.slots) : 'No preferred times'}</span>
                    {c.prefs.tz !== NZ && <span> ({c.prefs.tz})</span>}
                    {c.prefs.notes && <span className="block italic">“{c.prefs.notes}”</span>}
                  </p>
                ))}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between">
              <span className={LABEL}>Teachers</span>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-600">
                <button type="button" role="switch" aria-checked={matchGender} onClick={() => setMatchGender((v) => !v)}
                  className={`relative h-4 w-7 rounded-full transition-colors ${matchGender ? 'bg-wine-700' : 'bg-gray-300'}`}>
                  <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${matchGender ? 'left-3.5' : 'left-0.5'}`} />
                </button>
                Match gender
              </label>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {teacherInfo.map((x, i) => {
                const on = x.teacher.id === info.teacher.id;
                return (
                  <button key={x.teacher.id} onClick={() => { setTeacherId(x.teacher.id); setMain(null); setShortAt(null); }}
                    className={`rounded-md border p-3 text-left text-sm ${on ? 'border-wine-700 ring-1 ring-wine-700' : 'border-gray-200 hover:border-gray-300'}`}>
                    <span className="block font-medium">{x.teacher.full_name}</span>
                    <span className="block text-xs text-gray-500">{x.students} students · {Math.round(x.weekly * 10) / 10} hrs/week</span>
                    <span className={`block text-xs ${i === 0 && x.free > 0 && x.avail ? 'text-wine-700' : 'text-gray-500'}`}>
                      {!x.avail ? 'Weekly hours not set' : i === 0 && x.free > 0 ? `Best match · free ${x.free} of ${x.prefHours} preferred hours` : `Free ${x.free} of ${x.prefHours} preferred hours`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className={`${CARD} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-medium">{info.teacher.full_name}’s week <span className="text-xs font-normal text-gray-500">· NZ time</span></h2>
              <div className="flex flex-wrap gap-3 text-xs text-gray-600">
                <Legend className="border border-gray-300 bg-white">Available</Legend>
                <Legend className="bg-gray-200">Not available</Legend>
                <Legend className="bg-amber-200">Preferred</Legend>
                <Legend className="bg-gray-300">Booked</Legend>
                <Legend className="bg-green-200">Group to join</Legend>
                <Legend className="border border-red-400 bg-red-50">Student’s other program</Legend>
              </div>
            </div>

            {suggestions.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md bg-gray-50 p-2.5 text-xs">
                <span className="font-medium text-gray-700">Suggested</span>
                {suggestions.map((s) => (
                  <button key={s.label} onClick={() => { setMain(s.main); setShortAt(s.short); }}
                    className={`rounded-full border px-3 py-1 ${s.group ? 'border-green-500 bg-green-50 text-green-900' : 'border-gray-300 bg-white'} ${main === s.main && shortAt === s.short ? 'ring-2 ring-wine-600' : ''}`}>
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            <WeekGrid info={info} own={own.list.filter((x) => x.teacher_id !== info.teacher.id)} pref={pref} program={program} len={len} main={main} shortAt={shortAt} onPick={pick}
              onJoin={(g) => { setMain(g.at); setShortAt(g.shortAt); }} />
            <p className="mt-2 text-xs text-gray-500">
              Click a time for the main class, then for the short class. Click a green group to join it.
            </p>

            {checks.length > 0 && (
              <ul className="mt-3 space-y-1 rounded-md bg-amber-50 p-3 text-xs text-amber-900">{checks.map((c) => <li key={c}>{c}</li>)}</ul>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
              <p className="text-sm text-gray-700">
                {main == null ? 'Choose the main class time.' : (
                  <>Main <b>{minuteLabel(main)}</b>{shortAt != null ? <> · Short <b>{minuteLabel(shortAt)}</b></> : ' · now choose the short class'} · with {info.teacher.full_name}{groupAt ? ` · joins a group of ${groupAt.students.length}` : ''}</>
                )}
              </p>
              <button className={BTN} disabled={main == null || shortAt == null} onClick={() => setConfirm(true)}>Review and confirm</button>
            </div>
          </div>
        </div>
      ) : (
        <div className={`${CARD} p-6 text-sm text-gray-500`}>{teacherList.length ? 'Choose a student.' : 'Add a teacher first.'}</div>
      )}

      {confirm && info && (
        <ConfirmModal chosen={chosen} program={program} info={info} main={main} shortAt={shortAt} len={len} checks={checks} groupAt={groupAt}
          assigned={assigned} onClose={() => setConfirm(false)}
          onDone={async () => { setConfirm(false); setSel([]); await load(); onPlaced(); }} />
      )}
    </div>
  );
}

function Legend({ className, children }) {
  return <span className="inline-flex items-center gap-1.5"><span className={`inline-block h-3 w-3 rounded-sm ${className}`} />{children}</span>;
}

function WeekGrid({ info, own, pref, program, len, main, shortAt, onPick, onJoin }) {
  // Rows: half hours from the earliest to the latest relevant time, at least 7 am to 9 pm.
  const relevant = [...(info.avail || []), ...pref, ...info.busy].map((c) => (c * CELL) % 1440);
  // Times after midnight count as the evening before; the grid starts at 5 am at the earliest.
  const from = Math.max(5 * 60, Math.min(7 * 60, ...relevant.filter((m) => m >= 5 * 60).map((m) => Math.floor(m / 60) * 60)));
  const to = Math.min(24 * 60, Math.max(21 * 60, ...relevant.map((m) => Math.ceil((m + CELL) / 60) * 60)));
  const rows = [];
  for (let m = from; m < to; m += CELL) rows.push(m);
  const top = (at) => (((at % 1440) - from) / CELL) * ROW_PX;
  const height = (m) => (m / CELL) * ROW_PX - 2;
  const joinKeys = new Set(info.groups.filter((g) => g.program === program).map((g) => g.at));
  // Other classes, one block per time (several students = a group).
  const blocks = {};
  info.mine.forEach((s) => {
    const k = `${s.at}|${s.class_type}`;
    (blocks[k] ||= { at: s.at, minutes: s.minutes, type: s.class_type, program: s.program, names: [] }).names.push(s.student_name);
  });

  return (
    <div className="mt-4 overflow-x-auto rounded-md border border-gray-200">
      <div className="grid min-w-[700px]" style={{ gridTemplateColumns: '52px repeat(7, minmax(0, 1fr))' }}>
        <div className="border-b border-gray-200 bg-gray-50" />
        {DAY_SHORT.map((d) => <div key={d} className="border-b border-l border-gray-200 bg-gray-50 px-2 py-1.5 text-xs font-medium text-gray-600">{d}</div>)}
        <div className="relative" style={{ height: rows.length * ROW_PX }}>
          {rows.filter((m) => m % 60 === 0).map((m) => (
            <span key={m} className="absolute right-1.5 text-[10px] text-gray-400" style={{ top: ((m - from) / CELL) * ROW_PX }}>{`${(Math.floor(m / 60) % 12) || 12} ${m >= 720 ? 'pm' : 'am'}`}</span>
          ))}
        </div>
        {DAY_SHORT.map((d, day) => (
          <div key={d} className="relative border-l border-gray-200" style={{ height: rows.length * ROW_PX }}>
            {rows.map((m) => {
              const c = (day * 1440 + m) / CELL;
              const avail = !info.avail || info.avail.has(c);
              const p = pref.has(c);
              return (
                <button key={m} onClick={() => onPick(day * 1440 + m)} title={`${DAY_NAMES[day]} ${toTime(m)}`}
                  className={`block w-full ${m % 60 === 0 ? 'border-t border-gray-200' : 'border-t border-gray-100'} ${p ? (avail ? 'bg-amber-200/70 hover:bg-amber-300' : 'bg-amber-50 hover:bg-amber-100') : avail ? 'bg-white hover:bg-wine-50' : 'bg-gray-100 hover:bg-gray-200'}`}
                  style={{ height: ROW_PX }} />
              );
            })}
            {Object.values(blocks).filter((b) => Math.floor(b.at / 1440) === day).map((b) => {
              const join = b.type === 'main' && joinKeys.has(b.at);
              const g = join && info.groups.find((x) => x.program === program && x.at === b.at);
              return (
                <button key={`${b.at}|${b.type}`} onClick={join ? () => onJoin(g) : undefined} disabled={!join}
                  title={b.names.join(', ')}
                  className={`absolute inset-x-0.5 overflow-hidden rounded px-1 text-left text-[10px] leading-tight ${join ? 'border border-green-500 bg-green-100 text-green-900 hover:bg-green-200' : 'cursor-default bg-gray-300/80 text-gray-700'}`}
                  style={{ top: top(b.at) + 1, height: height(b.minutes) }}>
                  {b.names.length > 1 ? `${short(b.program)} · ${b.names.length}` : b.names[0]}{join ? ' · join' : ''}
                </button>
              );
            })}
            {own.filter((o) => Math.floor(o.at / 1440) === day).map((o) => (
              <div key={`own|${o.program}|${o.class_type}|${o.at}`} title={`${o.student_name}: ${short(o.program)} with another teacher`}
                className="pointer-events-none absolute inset-x-0.5 overflow-hidden rounded border border-red-400 bg-red-50 px-1 text-[10px] leading-tight text-red-800"
                style={{ top: top(o.at) + 1, height: height(o.minutes) }}>
                {short(o.program)} · own class
              </div>
            ))}
            {[[main, len, 'Main'], [shortAt, SHORT, 'Short']].filter(([at]) => at != null && Math.floor(at / 1440) === day).map(([at, m, label]) => (
              <div key={label} className="pointer-events-none absolute inset-x-0.5 overflow-hidden rounded bg-gray-900 px-1 text-[10px] leading-tight text-white ring-2 ring-white"
                style={{ top: top(at) + 1, height: height(m) }}>
                {label} {toTime(at % 1440)}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function ConfirmModal({ chosen, program, info, main, shortAt, len, checks, groupAt, assigned, onClose, onDone }) {
  const [link, setLink] = useState(info.teacher.meeting_link || groupAt?.students.find((s) => s.meeting_link)?.meeting_link || '');
  const [notice, setNotice] = useState({ send: true, note: '' });
  const [busy, setBusy] = useState(false);
  const weeks = PROGRAMS[program]?.duration?.weeks;
  const create = async () => {
    setBusy(true);
    let made = 0;
    const placed = [];
    try {
      for (const c of chosen) {
        const { assignError } = await createTimetable({
          studentId: c.student.id, program, teacherId: info.teacher.id, link, assignment: assigned[c.key],
          main: { day: toDay(main), time: toTime(main % 1440) }, short: { day: toDay(shortAt), time: toTime(shortAt % 1440) },
        });
        if (assignError) toast.warning(`${c.student.full_name}: timetable made, but the teacher could not be assigned`);
        made += 1;
        placed.push(c.student.id);
      }
      toast.success(made > 1 ? `${made} students placed with ${info.teacher.full_name}` : `${chosen[0].student.full_name} placed with ${info.teacher.full_name}`);
      email(placed);
      onDone();
    } catch (e) {
      console.error(e);
      toast.error(e.message || 'Could not create the timetable');
      if (made) { email(placed); onDone(); }
    } finally {
      setBusy(false);
    }
  };
  const email = (ids) => {
    if (!notice.send || !ids.length) return;
    sendClassNotice({
      kind: 'placed', studentIds: ids, program, teacherId: info.teacher.id, link, note: notice.note,
      items: [
        { label: 'Main class', at: nzAt(new Date(), toDay(main), toTime(main % 1440), { future: true }), minutes: len, weekly: true },
        { label: 'Short class', at: nzAt(new Date(), toDay(shortAt), toTime(shortAt % 1440), { future: true }), minutes: SHORT, weekly: true },
      ],
    });
  };
  const row = (label, at, minutes) => (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <span className="text-gray-500">{label}</span>
      <span className="text-right">
        <b>{minuteLabel(at, { long: true })}</b> · {minutes} min (NZ)
        {chosen.filter((c) => (c.student.timezone || NZ) !== NZ).map((c) => (
          <span key={c.key} className="block text-xs text-gray-500">{inZone(at, c.student.timezone)} for {c.student.full_name.split(' ')[0]} ({c.student.timezone})</span>
        ))}
      </span>
    </div>
  );
  return (
    <Modal title={`Place ${chosen.map((c) => c.student.full_name).join(' and ')}`} sub={`${PROGRAMS[program]?.name} with ${info.teacher.full_name}`} onClose={onClose}
      footer={<><button className={BTN_2} onClick={onClose}>Back</button><button className={BTN} disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create timetable'}</button></>}>
      <div className="divide-y divide-gray-100">
        {row('Main class', main, len)}
        {row('Short class', shortAt, SHORT)}
        <div className="flex justify-between py-2"><span className="text-gray-500">Starts</span><span>This week · {weeks ? `${weeks} weeks` : ''}</span></div>
        {groupAt && <div className="flex justify-between py-2"><span className="text-gray-500">Group</span><span>Joins {groupAt.students.map((s) => s.student_name).join(', ')}</span></div>}
      </div>
      <label className="block">
        <span className={LABEL}>Class link</span>
        <input className={INPUT} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://zoom.us/j/..." />
        {!info.teacher.meeting_link && <span className="mt-1 block text-xs text-gray-500">{info.teacher.full_name} has no class link yet. Set it on the Teachers page so all their classes use it.</span>}
      </label>
      {checks.length ? (
        <ul className="space-y-1 rounded-md bg-amber-50 p-3 text-xs text-amber-900">{checks.map((c) => <li key={c}>{c}</li>)}</ul>
      ) : (
        <p className="rounded-md bg-green-50 p-3 text-xs text-green-900">Both classes are within the teacher’s hours and the preferred times, with no clashes.</p>
      )}
      {chosen.some((c) => !c.prefs.slots.length) && <Pill tone="amber">No preferred times on record</Pill>}
      <NoticeFields value={notice} onChange={setNotice} who={`${chosen.length > 1 ? 'the students' : 'the student'} and ${info.teacher.full_name}`} />
    </Modal>
  );
}
