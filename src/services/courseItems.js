// Course items: weeks of typed items (lesson_chapters rows) and their due dates.
//
// Due dates come from each student's own class timetable (class_schedules), so
// one course works for every intake. A schedule row's week_number counts
// within its academic_year; lesson items use the overall week (EASI runs
// weeks 1–104), so rows are converted with weeksPerYear.

import { supabase } from './supabase';
import { PROGRAMS } from '../config/programs';
import { blockKey, isBlocked } from './timeAway';

export const ITEM_TYPES = {
  text: { label: 'Text lesson', short: 'Reading', badge: 'T', tone: 'bg-blue-50 text-blue-700' },
  pdf: { label: 'PDF', short: 'PDF', badge: 'PDF', tone: 'bg-gray-100 text-gray-700' },
  video: { label: 'Video', short: 'Video', badge: '▶', tone: 'bg-red-50 text-red-700' },
  quiz: { label: 'Quiz', short: 'Quiz', badge: 'Q', tone: 'bg-violet-50 text-violet-700' },
  recitation: { label: 'Recitation task', short: 'Recitation', badge: 'R', tone: 'bg-emerald-50 text-emerald-700' },
  check: { label: 'Check your learning', short: 'Self-check', badge: '✓', tone: 'bg-amber-50 text-amber-700' },
  play: { label: 'Play', short: 'Game', badge: '★', tone: 'bg-wine-50 text-wine-700' },
};
// Lesson quizzes: three attempts, pass at 80%. Also enforced in record_quiz_drill_attempt.
export const QUIZ_ATTEMPTS = 3;
export const QUIZ_PASS_PCT = 80;

export const ITEM_TYPE_ORDER = ['text', 'pdf', 'video', 'quiz', 'recitation', 'check', 'play'];

export const DUE_RULES = [
  { id: 'none', label: 'Optional (no due date)', short: 'Optional' },
  { id: 'before_main_class', label: "Before the week's main class", short: 'Before main class' },
  { id: 'end_of_week', label: 'End of the week (Sunday)', short: 'End of week' },
  { id: 'before_next_main_class', label: "Before next week's main class", short: 'Before next class' },
];
export const dueRuleLabel = (id) => DUE_RULES.find((r) => r.id === id)?.short || 'Optional';

// New items of these types default to due at the end of the week.
export const DEFAULT_DUE = { text: 'none', pdf: 'none', video: 'none', quiz: 'end_of_week', recitation: 'end_of_week', check: 'end_of_week', play: 'none' };

// Play: the week's Letter Match game. Always optional, so it is left out of "done" counts.
export const isOptional = (item) => item.item_type === 'play';
/** The game's level is its week, unless the item's content names another level. */
export const playLevel = (item) => Number(item.content) || item.week_number || 1;

// Self-checks: the item's content is one statement per line (also split this way in save_self_check).
export const CHECK_ANSWERS = [
  { id: 'not_yet', label: 'Not yet' },
  { id: 'almost', label: 'Almost' },
  { id: 'yes', label: 'Yes' },
];
export const CHECK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const checkStatements = (content) => [...new Set(String(content || '').split('\n').map((s) => s.trim()).filter(Boolean))];

/** Order items within a week. */
export const byPosition = (a, b) =>
  (a.position ?? a.chapter_number * 10) - (b.position ?? b.chapter_number * 10) || a.chapter_number - b.chapter_number;

export function weeksPerYear(program) {
  const p = PROGRAMS[program];
  const years = p?.duration?.years || 1;
  const weeks = p?.duration?.weeks || 52;
  return Math.ceil(weeks / years);
}

/** Overall week number of a class_schedules row. */
export const overallWeek = (row, program) =>
  ((row.academic_year || 1) - 1) * weeksPerYear(program) + row.week_number;

/** A class that no longer has to happen: done, or cancelled by the office. */
export const isFinished = (r) => r.status === 'completed' || r.status === 'cancelled';

const WEEKDAY = { monday: 0, tuesday: 1, wednesday: 2, thursday: 3, friday: 4, saturday: 5, sunday: 6 };

const at = (date, time) => {
  const d = new Date(date);
  const [hh = 0, mm = 0] = String(time || '00:00').split(':').map(Number);
  d.setHours(hh, mm, 0, 0);
  return d;
};

// class_schedules.completed_at is a timestamp without time zone holding UTC
// (written with toISOString). Read it as UTC: without the "Z" the browser
// takes it as local time, 13 hours early in NZ, which can move a class
// marked done on a Friday morning back into the week before.
const fromUtc = (ts) => {
  const s = String(ts).replace(' ', 'T');
  return new Date(/(Z|[+-]\d\d:?\d\d)$/i.test(s) ? s : `${s}Z`);
};

const mondayOf = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
};

/**
 * Class rows store a weekday and time per program week, not a calendar date;
 * a week moves on when its classes are marked completed. This gives each row
 * a start time (row.start):
 *   - a stored scheduled_date wins;
 *   - a completed class: its own weekday on or before the day it was marked
 *     done, at its class time (a class marked done late keeps its real day);
 *   - a cancelled class stores its own start in completed_at;
 *   - the first week with an unfinished class falls in this calendar week
 *     (next week if the week before had a class this week and this week has
 *     no class done yet), and later weeks
 *     follow one calendar week apart, skipping weeks blocked by leave or an
 *     approved absence (services/timeAway.js; load them with timeAwayReady()).
 * extraBlocked: more blocked weeks (blockKey strings), to preview a change.
 */
export function datedSchedules(schedules, now = new Date(), extraBlocked = null) {
  const rows = (schedules || []).filter((s) => s.week_number);
  const out = [];
  const byProgram = {};
  // One timetable per student and program (each has its own current week and blocked weeks).
  rows.forEach((r) => { (byProgram[`${r.student_id}|${r.program}`] ||= []).push(r); });
  Object.values(byProgram).forEach((list) => {
    const { program } = list[0];
    const wk = (r) => overallWeek(r, program);
    const pending = list.filter((r) => !isFinished(r)).map(wk);
    const current = pending.length ? Math.min(...pending) : null;
    const thisMonday = mondayOf(now);
    const doneStart = (r) => {
      if (r.status === 'cancelled') return at(fromUtc(r.completed_at), r.class_time);
      const day = WEEKDAY[String(r.day_of_week || '').toLowerCase()];
      const d = fromUtc(r.completed_at);
      d.setHours(0, 0, 0, 0);
      if (day != null) d.setDate(d.getDate() - (((d.getDay() + 6) % 7) - day + 7) % 7);
      return at(d, r.class_time);
    };
    // A week already started (one of its classes done) stays in this calendar week, even when the
    // week before was marked done late, this week (owner, 2026-12-20).
    const started = current != null && list.some((r) => wk(r) === current && isFinished(r));
    const shift = current != null && !started && list.some((r) => wk(r) === current - 1 && isFinished(r) && r.completed_at && doneStart(r) >= thisMonday) ? 1 : 0;
    // Monday of the calendar week for program week current + n: the n-th week not blocked for this student,
    // counting from this week (or next, with shift).
    const sid = list[0]?.student_id;
    const free = [];
    const mondayFor = (n) => {
      for (let i = free.length ? free[free.length - 1].i + 1 : shift; free.length <= n && i < shift + n + 400; i++) {
        const m = new Date(thisMonday);
        m.setDate(m.getDate() + 7 * i);
        if (!isBlocked(blockKey(sid, program, m), extraBlocked)) free.push({ i, m });
      }
      return free[n]?.m || null;
    };
    list.forEach((r) => {
      let start = null;
      if (r.scheduled_date) {
        start = String(r.scheduled_date).includes('T') ? new Date(r.scheduled_date) : at(`${r.scheduled_date}T00:00`, r.class_time);
      } else if (isFinished(r) && r.completed_at) {
        start = doneStart(r);
      } else if (current != null && WEEKDAY[String(r.day_of_week || '').toLowerCase()] != null && mondayFor(wk(r) - current)) {
        const d = new Date(mondayFor(wk(r) - current));
        d.setDate(d.getDate() + WEEKDAY[String(r.day_of_week).toLowerCase()]);
        start = at(d, r.class_time);
      }
      out.push({ ...r, start, overall_week: wk(r) });
    });
  });
  return out;
}

/** Week a student is on: the first with an unfinished class. */
export function currentWeek(schedules, program) {
  const pending = (schedules || []).filter((r) => r.program === program && !isFinished(r) && r.week_number).map((r) => overallWeek(r, program));
  return pending.length ? Math.min(...pending) : null;
}

/**
 * Class dates per overall week for one program:
 * { [week]: { main: Date|null, first: Date|null } }
 */
export function classDatesByWeek(schedules, program, now = new Date()) {
  const map = {};
  datedSchedules((schedules || []).filter((s) => s.program === program), now)
    .filter((s) => s.start)
    .forEach((s) => {
      const w = s.overall_week;
      const d = s.start;
      const e = map[w] || (map[w] = { main: null, first: null });
      if (s.class_type === 'main' && (!e.main || d < e.main)) e.main = d;
      if (!e.first || d < e.first) e.first = d;
    });
  return map;
}

const endOfSunday = (date) => {
  const d = new Date(date);
  const add = (7 - d.getDay()) % 7; // Sunday = 0
  d.setDate(d.getDate() + add);
  d.setHours(23, 59, 0, 0);
  return d;
};

/** Due date for an item, or null if it has none or the timetable is unknown. */
function ruleDate(item, dates) {
  if (!item?.due_rule || item.due_rule === 'none' || !item.week_number) return null;
  const wk = dates[item.week_number];
  const anchor = wk?.main || wk?.first;
  switch (item.due_rule) {
    case 'before_main_class':
      return anchor || null;
    case 'end_of_week':
      return anchor ? endOfSunday(anchor) : null;
    case 'before_next_main_class': {
      const nx = dates[item.week_number + 1];
      return nx?.main || nx?.first || (anchor ? endOfSunday(anchor) : null);
    }
    default:
      return null;
  }
}

/**
 * When an item is due. An item published after that date (to a week
 * already past) is due at the end of the week it was published, not overdue
 * at once.
 */
export function dueDate(item, dates) {
  const d = ruleDate(item, dates);
  const when = item?.published_at || item?.created_at;
  if (d && when) {
    const added = new Date(when);
    if (added > d) return endOfSunday(added);
  }
  return d;
}

export const fmtDue = (d) =>
  d.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Done-state for a student's items.
 * Returns { read:Set(itemId), quizByItem:{itemId:quizId}, attempts:{quizId:{score,total,passed,used}},
 *           recByItem:{itemId: recitation row},
 *           checkByItem:{itemId:{answers:[{s,a}], days:[0–6]}},
 *           playByItem:{itemId:{plays, best_right, best_total, best_seconds, missed:{tag:times}}},
 *           locks:{quizId:{ready, items:[{id,title,type,restudied}]}}  (quizzes failed 3 times),
 *           restudy:Set(itemId) (items to study again to unlock a quiz) }
 */
export async function loadProgress(items, { authUserId, studentId } = {}) {
  const ids = items.map((i) => i.id);
  const out = { read: new Set(), quizByItem: {}, attempts: {}, recByItem: {}, checkByItem: {}, playByItem: {}, locks: {}, restudy: new Set() };
  if (!ids.length) return out;

  const { data: quizzes } = await supabase
    .from('lesson_quizzes')
    .select('id, chapter_id, is_published')
    .in('chapter_id', ids);
  (quizzes || []).forEach((q) => { if (q.is_published) out.quizByItem[q.chapter_id] = q.id; });

  if (authUserId) {
    const quizIds = Object.values(out.quizByItem);
    const [att, read] = await Promise.all([
      quizIds.length
        ? supabase.from('quiz_drill_attempts').select('quiz_id, score, best_score, total_questions, passed, attempts_count').eq('student_id', authUserId).in('quiz_id', quizIds)
        : Promise.resolve({ data: [] }),
      supabase.from('lesson_progress').select('chapter_id').eq('student_id', authUserId).in('chapter_id', ids),
    ]);
    (att.data || []).forEach((a) => {
      out.attempts[a.quiz_id] = { score: a.best_score ?? a.score, total: a.total_questions, passed: !!a.passed, used: a.attempts_count };
    });
    out.read = new Set((read.data || []).map((r) => r.chapter_id));

    // Quizzes failed 3 times: what to study again before 3 new attempts.
    const locked = Object.entries(out.attempts).filter(([, a]) => !a.passed && a.used >= QUIZ_ATTEMPTS).map(([id]) => id);
    const states = await Promise.all(locked.map((id) => supabase.rpc('quiz_restudy_status', { p_quiz_id: id })));
    locked.forEach((id, i) => {
      const st = states[i].data;
      if (!st?.locked) return;
      out.locks[id] = st;
      (st.items || []).forEach((it) => { if (!it.restudied) out.restudy.add(it.id); });
    });
  }

  const checkIds = items.filter((i) => i.item_type === 'check').map((i) => i.id);
  if (authUserId && checkIds.length) {
    const { data: checks, error } = await supabase.from('lesson_self_checks')
      .select('chapter_id, answers, days').eq('student_id', authUserId).in('chapter_id', checkIds);
    // Showing none would let a student's next tick overwrite the answers already saved.
    if (error) throw error;
    (checks || []).forEach((c) => { out.checkByItem[c.chapter_id] = { answers: c.answers || [], days: c.days || [] }; });
  }

  const playIds = items.filter((i) => i.item_type === 'play').map((i) => i.id);
  if (authUserId && playIds.length) {
    const { data: plays } = await supabase.from('lesson_plays')
      .select('chapter_id, plays, best_right, best_total, best_seconds, missed').eq('student_id', authUserId).in('chapter_id', playIds);
    (plays || []).forEach((r) => { out.playByItem[r.chapter_id] = r; });
  }

  const recIds = items.filter((i) => i.item_type === 'recitation').map((i) => i.id);
  if (studentId && recIds.length) {
    const { data: recs } = await supabase
      .from('recitations')
      .select('id, lesson_item_id, status, grade, submitted_at, reviewed_at')
      .eq('student_id', studentId)
      .in('lesson_item_id', recIds);
    (recs || []).forEach((r) => { out.recByItem[r.lesson_item_id] = r; });
  }
  return out;
}

/** Whether a student has finished an item. */
export function isDone(item, p) {
  if (!p) return false;
  if (item.item_type === 'quiz') {
    const q = p.quizByItem[item.id];
    const a = q && p.attempts[q];
    return q ? !!a?.passed : p.read.has(item.id);
  }
  if (item.item_type === 'recitation') {
    const r = p.recByItem[item.id];
    return r ? r.status === 'submitted' || r.status === 'reviewed' : false;
  }
  if (item.item_type === 'play') return !!p.playByItem?.[item.id];
  return p.read.has(item.id);
}

/**
 * Unfinished items due in the next 7 days, or overdue by up to 14 days,
 * soonest first: [{ item, date }].
 */
export function dueSoon(items, progress, dates, now = new Date()) {
  return items
    .filter((i) => !isDone(i, progress))
    .map((i) => ({ item: i, date: dueDate(i, dates) }))
    .filter((x) => x.date && x.date - now < 7 * 86400000 && now - x.date < 14 * 86400000)
    .sort((a, b) => a.date - b.date);
}

/** Record that the signed-in student finished (or studied again) an item. */
export async function markDone(itemId) {
  const { error } = await supabase.rpc('mark_studied', { p_chapter_id: itemId });
  if (error) throw error;
}

/** Save the signed-in student's self-check. answers: {statement: answer}. Resolves true once all are answered. */
export async function saveSelfCheck(itemId, answers, days) {
  const { data, error } = await supabase.rpc('save_self_check', { p_chapter_id: itemId, p_answers: answers, p_days: days });
  if (error) throw error;
  return !!data;
}

/** Save a finished game: {right, total, seconds, missed:{tag: times}}. Resolves to the student's row for this item. */
export async function savePlay(itemId, { right, total, seconds, missed }) {
  const { data, error } = await supabase.rpc('save_play', {
    p_chapter_id: itemId, p_right: right, p_total: total, p_seconds: seconds, p_missed: missed,
  });
  if (error) throw error;
  return data;
}

const AR_TRANSLIT = {
  ا: 'a', ب: 'b', ت: 't', ث: 'th', ج: 'j', ح: 'h', خ: 'kh', د: 'd', ذ: 'dh', ر: 'r', ز: 'z', س: 's', ش: 'sh',
  ص: 's', ض: 'd', ط: 't', ظ: 'z', ع: 'a', غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h',
  و: 'w', ي: 'y', ة: 'h', ء: '', أ: 'a', إ: 'i', آ: 'a', ى: 'a', ئ: 'y', ؤ: 'w',
};

export const slugify = (text) =>
  String(text || '')
    .replace(/[؀-ۿ]/g, (ch) => AR_TRANSLIT[ch] ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'item';

/** QARI lessons are made with their own layout, which the normal editor would strip. */
export const isLaidOut = (html) => /^\s*<div class="ql\b/.test(html || '');
