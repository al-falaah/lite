import { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { ArrowLeft, BookOpen, Check, ChevronRight, Menu, X } from 'lucide-react';
import { supabase } from '../../services/supabase';
import { PROGRAMS } from '../../config/programs';
import { getYouTubeEmbedUrl } from '../../utils/youtube';
import { processContentForRTL, textDir } from '../../utils/rtl';
import { passageLabel } from '../../services/recitationPassages';
import {
  ITEM_TYPES, QUIZ_ATTEMPTS, QUIZ_PASS_PCT, classDatesByWeek, dueDate, dueSoon, fmtDue, isDone, isOptional, markDone,
} from '../../services/courseItems';
import useCourseItems from '../../hooks/useCourseItems';
import { Spinner, EmptyState } from '../common/DataStates';
import LessonPdfs from './LessonPdfs';
import RecitationPractice from './RecitationPractice';
import SelfCheck from './SelfCheck';
import PlayItem from './PlayItem';
import PassageView from '../recitation/PassageView';
import useBackClose from '../../hooks/useBackClose';

const sanitize = (html) => DOMPurify.sanitize(html, {
  ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'u', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr',
    'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'div', 'span',
    'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'img', 'sup', 'figure', 'figcaption',
    'style', 'section', 'header', 'footer', 'nav', 'article',
    'svg', 'defs', 'linearGradient', 'stop', 'rect', 'circle', 'ellipse', 'line', 'polygon', 'text', 'tspan', 'path', 'g'],
  ALLOWED_ATTR: ['class', 'href', 'src', 'alt', 'title', 'target', 'rel', 'style', 'id', 'dir', 'data-footnote', 'loading',
    'viewBox', 'xmlns', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
    'width', 'height', 'opacity', 'transform', 'text-anchor', 'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing',
    'points', 'offset', 'stop-color', 'stop-opacity', 'd', 'direction', 'colspan', 'rowspan'],
});

const PROSE = 'lesson-callouts prose max-w-none sm:prose-lg prose-headings:font-semibold prose-headings:tracking-tight prose-headings:text-gray-900 ' +
  'prose-p:text-gray-800 prose-p:leading-[1.8] prose-li:text-gray-800 prose-strong:text-gray-900 prose-a:text-wine-700 prose-a:underline-offset-2 ' +
  'prose-h2:mt-10 prose-h2:text-2xl prose-h3:text-lg prose-blockquote:border-wine-700 prose-blockquote:font-normal prose-blockquote:not-italic ' +
  'prose-table:text-sm prose-th:border prose-th:border-gray-200 prose-th:bg-gray-50 prose-th:px-3 prose-th:py-2 [&_th]:!text-gray-900 ' +
  'prose-td:border prose-td:border-gray-200 prose-td:px-3 prose-td:py-2 prose-img:mx-auto prose-img:rounded-lg prose-img:cursor-zoom-in ' +
  'prose-code:before:content-none prose-code:after:content-none';

const isFullHtml = (item) => item?.content_type === 'full_html' || /^\s*<(!DOCTYPE|html)/i.test(item?.content || '');
const hasText = (html) => String(html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, '').trim().length > 0;
const readMinutes = (html) => Math.max(1, Math.round(String(html || '').replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length / 200));

function itemMeta(item) {
  switch (item.item_type) {
    case 'text': return isFullHtml(item) ? 'Reading' : `Reading · ${readMinutes(item.content)} min`;
    case 'video': return 'Video';
    case 'pdf': return (item.attachments || []).length > 1 ? `PDF · ${item.attachments.length} files` : 'PDF';
    case 'quiz': return 'Quiz';
    case 'recitation': return 'Record and send';
    case 'check': return 'Your teacher sees this';
    case 'play': return 'Optional game · 2 min';
    default: return '';
  }
}

const ACTION = { text: 'Read', video: 'Watch', pdf: 'Open', quiz: 'Start', recitation: 'Record', check: 'Answer', play: 'Play' };

// Items group by week; the course overview is its own group, shown first.
const weekKey = (i) => (i.is_overview ? 'overview' : (i.week_number || 0));
const weekLabel = (w) => (w === 'overview' ? 'Course overview' : w ? `Week ${w}` : 'Other lessons');
const weekOrder = (w) => (w === 'overview' ? -1 : w || 9999);

function StatusDot({ done }) {
  if (done) return <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-600 text-white"><Check className="h-3 w-3" strokeWidth={3} /></span>;
  return <span className="h-5 w-5 shrink-0 rounded-full border-2 border-gray-300" />;
}

function DueBadge({ date, now }) {
  if (!date) return null;
  const overdue = date < now;
  const soon = !overdue && date - now < 7 * 86400000;
  const cls = overdue ? 'bg-red-50 text-red-700' : soon ? 'bg-amber-50 text-amber-800' : 'bg-gray-100 text-gray-600';
  return <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{overdue ? 'Overdue · ' : 'Due '}{fmtDue(date)}</span>;
}

/**
 * Lessons: a program's courses as weeks of items (reading, PDF, video, quiz,
 * recitation), each week collapsible, with due dates from the student's own
 * timetable. Opening an item shows it in the reader.
 *
 * Student portal: pass enrollments, schedules, studentId, currentWeekByProgram
 * and autoResume (records progress). Teacher portal and the course builder
 * preview pass previewProgram (and optionally previewCourseIds and
 * previewChapterId to open one item straight away).
 */
export default function StudentLessons({
  enrollments,
  programs: programsProp,
  currentWeekByProgram,
  schedules = [],
  studentId,
  teacherIdByProgram = {},
  activeProgram, // portal's program switcher (controls this view when set)
  autoResume = false,
  resumeSignal = 0,
  onReaderChange,
  previewProgram,
  previewChapterId,
  onPreviewClose,
  previewCourseIds,
}) {
  const programs = useMemo(() => {
    const list = previewProgram ? [previewProgram]
      : programsProp || (enrollments || []).filter((e) => e.status === 'active').map((e) => e.program);
    return [...new Set(list.filter(Boolean))];
  }, [previewProgram, programsProp, enrollments]);

  const [program, setProgram] = useState(programs[0] || null);
  useEffect(() => {
    if (activeProgram && programs.includes(activeProgram)) setProgram(activeProgram);
    else if (!programs.includes(program)) setProgram(programs[0] || null);
  }, [programs, program, activeProgram]);

  const student = autoResume && !!studentId;
  const { loading, error, courses, items, weekTitles, progress, reload, setProgress } =
    useCourseItems(program, { studentId: student ? studentId : null, courseIds: previewCourseIds });

  const [openId, setOpenId] = useState(null); // item id
  const [openWeeks, setOpenWeeks] = useState({});
  const [now, setNow] = useState(() => new Date());

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);

  // Pick up quiz attempts made in the quiz tab when the student comes back.
  useEffect(() => {
    const onFocus = () => reload();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [reload]);

  const dates = useMemo(() => classDatesByWeek(schedules, program), [schedules, program]);
  const currentWeek = currentWeekByProgram?.[program] || null;
  const totalWeeks = Math.max(PROGRAMS[program]?.duration?.weeks || 0, ...courses.map((c) => c.week_count || 0), ...items.map((i) => i.week_number || 0));

  const weeks = useMemo(() => {
    const m = new Map();
    items.forEach((i) => { const k = weekKey(i); if (!m.has(k)) m.set(k, []); m.get(k).push(i); });
    return [...m.entries()].sort((a, b) => weekOrder(a[0]) - weekOrder(b[0])).map(([week, list]) => ({ week, list }));
  }, [items]);


  const done = (item) => isDone(item, progress);
  const counted = items.filter((i) => !isOptional(i));
  const doneCount = counted.filter(done).length;
  const courseTitle = (id) => courses.find((c) => c.id === id)?.title;
  const multiCourse = courses.length > 1;

  // Open the current week (or the first week with work left) once data arrives.
  const openedFor = useRef(null);
  useEffect(() => {
    if (loading || !weeks.length || openedFor.current === program) return;
    openedFor.current = program;
    const target = (currentWeek && weeks.find((w) => w.week === currentWeek))
      || weeks.find((w) => w.week && w.week !== 'overview' && w.list.some((i) => !isOptional(i) && !done(i)))
      || weeks[0];
    // Early on, also open the course overview while it has unread items.
    const ov = weeks.find((w) => w.week === 'overview');
    const early = !currentWeek || currentWeek <= 2;
    setOpenWeeks({ [target.week]: true, ...(ov && early && ov.list.some((i) => !done(i)) ? { overview: true } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, weeks, program, currentWeek]);

  const due = useMemo(() => (student ? dueSoon(items, progress, dates, now) : []), [student, items, progress, dates, now]);

  // Reader -----------------------------------------------------------------

  const openItem = (id) => {
    setOpenId(id);
    try { localStorage.setItem(`lessonResume:${program}`, id); } catch { /* ignore */ }
  };
  const closeReader = () => { setOpenId(null); onPreviewClose?.(); };

  useBackClose(!!openId, closeReader);
  useEffect(() => { onReaderChange?.(!!openId); }, [openId, onReaderChange]);
  useEffect(() => () => onReaderChange?.(false), [onReaderChange]);

  // Home → Continue: the last item opened, else the first unfinished one.
  const handledResume = useRef(0);
  useEffect(() => {
    if (!resumeSignal || resumeSignal === handledResume.current || loading || !items.length) return;
    handledResume.current = resumeSignal;
    let id = null;
    try { id = localStorage.getItem(`lessonResume:${program}`); } catch { /* ignore */ }
    const last = items.find((i) => i.id === id);
    const next = items.find((i) => !done(i));
    const target = (last && !done(last) ? last : next) || last || items[0];
    if (target) openItem(target.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeSignal, loading, items]);


  const handledPreview = useRef(null);
  useEffect(() => {
    if (!previewChapterId || loading || handledPreview.current === previewChapterId) return;
    if (items.some((i) => i.id === previewChapterId)) { handledPreview.current = previewChapterId; setOpenId(previewChapterId); }
  }, [previewChapterId, loading, items]);

  if (!programs.length) {
    return <EmptyState icon={BookOpen} title={programsProp ? 'No programs assigned' : 'No active enrollments'} />;
  }

  if (openId) {
    const item = items.find((i) => i.id === openId);
    if (item) {
      return (
        <Reader
          item={item}
          items={items}
          weeks={weeks}
          weekTitles={weekTitles}
          courseTitle={courseTitle}
          progress={progress}
          dates={dates}
          now={now}
          student={student}
          studentId={studentId}
          program={program}
          teacherId={teacherIdByProgram[program]}
          onOpen={openItem}
          onClose={closeReader}
          onDone={(id) => {
            if (!student) return;
            const again = !!progress?.restudy?.has(id);
            setProgress((p) => (p ? { ...p, read: new Set(p.read).add(id) } : p));
            markDone(id)
              .then(() => { if (again) reload(); })
              .catch((e) => console.error('Could not save progress:', e));
          }}
          onChanged={reload}
          onChecked={(id, check, isDone) => setProgress((p) => (p ? {
            ...p,
            checkByItem: { ...p.checkByItem, [id]: check },
            read: isDone ? new Set(p.read).add(id) : p.read,
          } : p))}
          onPlayed={(id, row) => setProgress((p) => (p ? { ...p, playByItem: { ...p.playByItem, [id]: row } } : p))}
        />
      );
    }
  }

  return (
    <div className="mashq-vars">
      {programs.length > 1 && !activeProgram && (
        <div className="mb-5 inline-flex rounded-md border border-gray-300 bg-white p-0.5">
          {programs.map((p) => (
            <button key={p} onClick={() => setProgram(p)}
              className={`rounded px-3 py-1.5 text-sm font-medium ${program === p ? 'bg-wine-700 text-white' : 'text-gray-600 hover:bg-gray-100'}`}>
              {PROGRAMS[p]?.shortName || p}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12"><Spinner size="sm" /></div>
      ) : error ? (
        <div className="py-12 text-center">
          <p className="text-sm text-gray-600">Couldn't load your lessons.</p>
          <button onClick={reload} className="mt-3 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50">Try again</button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold tracking-tight text-gray-900" dir="auto">
                {courses.length === 1 ? courses[0].title : `${PROGRAMS[program]?.shortName || program} lessons`}
              </h1>
              <p className="mt-1 text-sm text-gray-500">
                {currentWeek ? `Week ${currentWeek} of ${totalWeeks}` : `${totalWeeks} weeks`}
                {student && items.length > 0 ? ` · ${doneCount} of ${counted.length} items done` : ''}
              </p>
            </div>
            {student && counted.length > 0 && (
              <div className="w-48">
                <div className="h-2 rounded-full bg-gray-200"><div className="h-2 rounded-full bg-wine-700 transition-all" style={{ width: `${Math.round((doneCount / counted.length) * 100)}%` }} /></div>
                <p className="mt-1 text-right text-xs text-gray-500">{Math.round((doneCount / counted.length) * 100)}%</p>
              </div>
            )}
          </div>

          {student && due.length > 0 && (
            <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <span className="font-medium">Due soon: </span>
              {[
                ...due.map(({ item, date }) => (
                  <button key={item.id} onClick={() => openItem(item.id)} className={`underline-offset-2 hover:underline ${date < now ? 'text-red-700' : ''}`} dir="auto">
                    {item.title} ({date < now ? 'overdue, ' : ''}{fmtDue(date)})
                  </button>
                )),
              ].reduce((acc, el, i) => (i ? [...acc, <span key={`s${i}`} className="mx-1.5 text-amber-400">·</span>, el] : [el]), [])}
            </div>
          )}

          {items.length === 0 ? (
            <div className="mt-6"><EmptyState icon={BookOpen} title="No lessons yet" description="Lessons for this program will appear here." /></div>
          ) : (
            <div className="mt-5 space-y-3">
              {weeks.map(({ week, list }) => {
                const isOpen = !!openWeeks[week];
                const need = list.filter((i) => !isOptional(i));
                const wDone = need.filter(done).length;
                const complete = student && need.length > 0 && wDone === need.length;
                const label = weekLabel(week);
                const title = week && week !== 'overview' ? weekTitles[week] : '';
                return (
                  <section key={week} className="rounded-lg border border-gray-200 bg-white">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenWeeks((o) => ({ ...o, [week]: !isOpen }))}
                      className={`flex w-full items-center gap-3 px-4 py-3 text-left ${isOpen ? 'border-b border-gray-100' : ''} hover:bg-gray-50`}
                    >
                      <ChevronRight className={`h-4 w-4 shrink-0 transition-transform text-gray-400 ${isOpen ? 'rotate-90' : ''}`} />
                      <span className={`min-w-0 truncate font-medium text-gray-900`} dir="auto">{label}{title ? ` · ${title}` : ''}</span>
                      {student && week === currentWeek && <span className="shrink-0 rounded-full bg-wine-50 px-2 py-0.5 text-xs font-medium text-wine-700">This week</span>}
                      {week === 'overview' && !complete && <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Start here</span>}
                      <span className="ml-auto shrink-0 text-xs">
                        {complete ? <span className="inline-flex items-center gap-1 font-medium text-green-700"><Check className="h-3.5 w-3.5" /> Complete</span>
                            : student ? <span className="text-gray-500">{wDone} of {need.length} done</span>
                              : <span className="text-gray-500">{list.length} item{list.length > 1 ? 's' : ''}</span>}
                      </span>
                    </button>
                    {isOpen && (
                      <ul className="divide-y divide-gray-100 text-sm">
                        {list.map((i) => {
                          const d = done(i);
                          const date = d ? null : dueDate(i, dates);
                          const rec = progress?.recByItem?.[i.id];
                          const quizId = progress?.quizByItem?.[i.id];
                          const att = quizId ? progress.attempts[quizId] : null;
                          return (
                            <li key={i.id}>
                              <button onClick={() => openItem(i.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50">
                                {student ? <StatusDot done={d} /> : <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-semibold ${ITEM_TYPES[i.item_type]?.tone}`}>{ITEM_TYPES[i.item_type]?.badge}</span>}
                                <span className="min-w-0 flex-1">
                                  <span className={`${d ? 'text-gray-700' : 'font-medium text-gray-900'}`} dir="auto">{i.title}</span>
                                  <span className="text-gray-400"> · {itemMeta(i)}{multiCourse ? ` · ${courseTitle(i.course_id)}` : ''}</span>
                                </span>
                                {att && <QuizBadge att={att} lock={progress.locks?.[quizId]} />}
                                {rec?.status === 'submitted' && <span className="shrink-0 text-xs text-gray-500">With your teacher</span>}
                                {rec?.status === 'reviewed' && <span className="shrink-0 text-xs text-green-700">Graded</span>}
                                <DueBadge date={date} now={now} />
                                <span className="hidden shrink-0 font-medium text-wine-700 sm:inline">{d && !isOptional(i) ? 'Review' : ACTION[i.item_type]}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Reader ─────────────────────────────────────────────────────────────────

function Reader({ item, items, weeks, weekTitles, courseTitle, progress, dates, now, student, studentId, program, teacherId, onOpen, onClose, onDone, onChanged, onChecked, onPlayed }) {
  const [outline, setOutline] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const scroller = useRef(null);

  const open = items;
  const idx = open.findIndex((i) => i.id === item.id);
  const prev = idx > 0 ? open[idx - 1] : null;
  const next = idx >= 0 && idx < open.length - 1 ? open[idx + 1] : null;
  const weekItems = item.standalone ? [] : items.filter((i) => weekKey(i) === weekKey(item));
  const weekNeed = weekItems.filter((i) => !isOptional(i));
  const weekDone = weekNeed.filter((i) => isDone(i, progress)).length;
  const done = !item.standalone && isDone(item, progress);
  const date = done || item.standalone ? null : dueDate(item, dates);

  useEffect(() => { scroller.current?.scrollTo(0, 0); setOutline(false); }, [item.id]);
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; };
  }, []);
  useEffect(() => {
    if (!lightbox) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setLightbox(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const completable = ['text', 'video', 'pdf'].includes(item.item_type);
  // Part of a week whose quiz is locked until the student studies it again.
  const restudy = !!progress?.restudy?.has(item.id);
  const goNext = () => { if (next) onOpen(next.id); else onClose(); };

  const sidebar = (
    <nav className="space-y-0.5 p-3 text-sm">
      {!item.standalone && (
        <>
          <p className="px-2 pb-2 pt-1 text-xs font-medium text-gray-500" dir="auto">
            {weekLabel(weekKey(item))}{!item.is_overview && weekTitles[item.week_number] ? ` · ${weekTitles[item.week_number]}` : ''}
          </p>
          {weekItems.map((i) => {
            const on = i.id === item.id;
            const d = isDone(i, progress);
            return (
              <button key={i.id} onClick={() => onOpen(i.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left ${on ? 'bg-white font-medium text-gray-900 shadow-sm ring-1 ring-gray-200' : 'text-gray-600 hover:bg-white/70'}`}>
                {student ? (d ? <Check className="h-4 w-4 shrink-0 text-green-600" /> : <span className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-gray-300" />)
                  : <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-[9px] font-semibold ${ITEM_TYPES[i.item_type]?.tone}`}>{ITEM_TYPES[i.item_type]?.badge}</span>}
                <span className="min-w-0 truncate" dir="auto">{i.title}</span>
              </button>
            );
          })}
        </>
      )}
      <p className="px-2 pb-2 pt-5 text-xs font-medium text-gray-500">Other weeks</p>
      {weeks.filter((w) => w.week !== weekKey(item)).map((w) => (
        <button key={w.week} onClick={() => onOpen(w.list[0].id)} className="block w-full truncate rounded-md px-2 py-1.5 text-left text-gray-500 hover:bg-white/70 hover:text-gray-900" dir="auto">
          {weekLabel(w.week)}{w.week !== 'overview' && weekTitles[w.week] ? ` · ${weekTitles[w.week]}` : ''}
        </button>
      ))}
    </nav>
  );

  return (
    <div className="mashq-vars fixed inset-0 z-40 flex flex-col bg-white font-sans text-gray-900">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-gray-200 px-3 sm:px-5">
        <button onClick={onClose} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100">
          <ArrowLeft className="h-4 w-4" /> Lessons
        </button>
        <span className="hidden h-5 w-px bg-gray-200 sm:block" />
        <p className="hidden min-w-0 truncate text-sm text-gray-500 sm:block" dir="auto">
          {item.standalone ? 'Recitation' : <>{courseTitle(item.course_id)} / <span className="text-gray-900">{weekLabel(weekKey(item))}</span></>}
        </p>
        <div className="ml-auto flex items-center gap-3">
          {student && weekNeed.length > 0 && (
            <>
              <div className="hidden h-1.5 w-40 rounded-full bg-gray-200 sm:block"><div className="h-1.5 rounded-full bg-wine-700" style={{ width: `${Math.round((weekDone / weekNeed.length) * 100)}%` }} /></div>
              <span className="text-xs text-gray-500">{weekDone} of {weekNeed.length}</span>
            </>
          )}
          <button onClick={() => setOutline(true)} className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100 lg:hidden" aria-label="Show this week's items"><Menu className="h-5 w-5" /></button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-72 shrink-0 overflow-y-auto border-r border-gray-200 bg-gray-50 lg:block">{sidebar}</aside>
        {outline && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-gray-900/40" onClick={() => setOutline(false)} />
            <aside className="absolute inset-y-0 right-0 w-80 max-w-[85vw] overflow-y-auto bg-gray-50 shadow-xl">
              <div className="flex justify-end p-2"><button onClick={() => setOutline(false)} className="rounded p-1.5 text-gray-500 hover:bg-gray-200" aria-label="Close"><X className="h-5 w-5" /></button></div>
              {sidebar}
            </aside>
          </div>
        )}

        <main ref={scroller} className="min-w-0 flex-1 overflow-y-auto">
          <article className={`mx-auto px-5 py-8 sm:px-8 sm:py-10 ${item.item_type === 'text' && !isFullHtml(item) ? 'max-w-3xl' : 'max-w-4xl'}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-sm font-medium text-wine-700">{item.standalone ? 'Recitation' : itemMeta(item)}</p>
              {date && <DueBadge date={date} now={now} />}
              {done && !restudy && <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700"><Check className="h-3.5 w-3.5" /> Done</span>}
              {restudy && <span className="text-xs font-medium text-amber-700">Study again to unlock the quiz</span>}
            </div>
            <h1 dir={textDir(item.title)} className={`mt-1 text-2xl font-semibold tracking-tight sm:text-3xl ${textDir(item.title) === 'rtl' ? 'text-right' : ''}`}>{item.title}</h1>

            <div className="mt-6">
              <ItemBody item={item} progress={progress} student={student} studentId={studentId} program={program} teacherId={teacherId}
                onImage={setLightbox} onChanged={onChanged} onChecked={onChecked} onPlayed={onPlayed} onOpen={onOpen} />
            </div>

            {!item.standalone && (
              <div className="mt-12 flex items-center justify-between gap-3 border-t border-gray-200 pt-6">
                <button onClick={() => prev && onOpen(prev.id)} disabled={!prev}
                  className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40">← Previous</button>
                {student && completable && (!done || restudy) ? (
                  <button onClick={() => { onDone(item.id); goNext(); }} className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800">
                    {restudy ? (next ? 'Studied again, continue →' : 'Studied again') : next ? 'Mark complete and continue →' : 'Mark complete'}
                  </button>
                ) : next ? (
                  <button onClick={goNext} className="max-w-[70%] truncate rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800" dir="auto">Next: {next.title} →</button>
                ) : (
                  <button onClick={onClose} className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50">Back to lessons</button>
                )}
              </div>
            )}
            <p className="mt-10 text-center text-xs text-gray-400">© {new Date().getFullYear()} The FastTrack Madrasah. All rights reserved.</p>
          </article>
        </main>
      </div>

      {lightbox && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4" onClick={() => setLightbox(null)} role="dialog" aria-modal="true">
          <button onClick={() => setLightbox(null)} className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20" aria-label="Close"><X className="h-5 w-5" /></button>
          <img src={lightbox} alt="" onClick={(e) => e.stopPropagation()} className="max-h-[90vh] max-w-full rounded-lg object-contain" />
        </div>
      )}

      <style>{LESSON_CSS}</style>
    </div>
  );
}

function FullHtml({ item }) {
  return (
    <iframe
      srcDoc={item.content}
      title={item.title}
      sandbox="allow-same-origin"
      className="block w-full rounded-lg border border-gray-200"
      style={{ minHeight: '70vh' }}
      onLoad={(e) => {
        const doc = e.target.contentDocument;
        if (!doc) return;
        const fit = () => { e.target.style.height = `${doc.documentElement.scrollHeight}px`; };
        fit();
        new ResizeObserver(fit).observe(doc.documentElement);
      }}
    />
  );
}

function Prose({ html, onImage }) {
  return (
    <div
      className={PROSE}
      onClick={(e) => { if (e.target.tagName === 'IMG' && e.target.src) onImage(e.target.src); }}
      dangerouslySetInnerHTML={{ __html: sanitize(processContentForRTL(html)) }}
    />
  );
}

const pctOf = (att) => (att?.total ? Math.round((att.score / att.total) * 100) : 0);

function QuizBadge({ att, lock }) {
  if (att.passed) return <span className="shrink-0 text-xs text-green-700">Passed · {pctOf(att)}%</span>;
  if (lock) return <span className="shrink-0 text-xs text-amber-700">{lock.ready ? 'Unlocked · 3 new attempts' : 'Study the lesson again to unlock'}</span>;
  const left = Math.max(0, QUIZ_ATTEMPTS - (att.used || 0));
  return <span className="shrink-0 text-xs text-gray-500">Best {pctOf(att)}% · {left} {left === 1 ? 'attempt' : 'attempts'} left</span>;
}

function QuizBody({ item, progress, student, onOpen }) {
  const quizId = progress?.quizByItem?.[item.id];
  const att = quizId ? progress.attempts[quizId] : null;
  const lock = quizId ? progress.locks?.[quizId] : null;
  const [count, setCount] = useState(null);
  useEffect(() => {
    if (!quizId) return;
    supabase.from('quiz_questions').select('id', { count: 'exact', head: true }).eq('quiz_id', quizId)
      .then((c) => setCount(c.count || 0));
  }, [quizId]);

  if (!quizId) return <p className="text-gray-600">This quiz is not ready yet.</p>;
  const used = att?.used || 0;
  const left = Math.max(0, QUIZ_ATTEMPTS - used);
  // After 3 failed attempts: 3 new attempts once the week's lesson is studied again.
  const canStart = !student || (!att?.passed && (left > 0 || lock?.ready));
  const open = () => window.open(`/student/quiz/${quizId}`, '_blank');
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-6">
      <p className="text-gray-700">
        {count == null ? '…' : `${count} question${count === 1 ? '' : 's'}`} · pass mark {QUIZ_PASS_PCT}% · {QUIZ_ATTEMPTS} attempts
      </p>
      {student && att && (
        <p className="mt-1 text-sm text-gray-600">
          {att.passed
            ? <>Passed with <span className="font-medium text-gray-900">{pctOf(att)}%</span>.</>
            : <>Best score <span className="font-medium text-gray-900">{pctOf(att)}%</span>. {left ? `${left} ${left === 1 ? 'attempt' : 'attempts'} left.` : lock?.ready ? 'You have studied the lesson again. You have 3 new attempts.' : 'You have used all 3 attempts.'}</>}
        </p>
      )}
      {student && lock && !lock.ready && (
        <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm">
          <p className="font-medium text-amber-900">Study this week&apos;s lesson again to unlock 3 new attempts.</p>
          <p className="mt-0.5 text-amber-800">Open each item and select &ldquo;Studied again&rdquo; at the end.</p>
          <ul className="mt-3 space-y-1.5">
            {(lock.items || []).map((it) => (
              <li key={it.id} className="flex items-center justify-between gap-3">
                <span dir="auto" className={it.restudied ? 'text-gray-500' : 'text-gray-900'}>{it.title}</span>
                {it.restudied
                  ? <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-green-700"><Check className="h-3.5 w-3.5" /> Studied again</span>
                  : <button onClick={() => onOpen?.(it.id)} className="shrink-0 rounded-md border border-gray-300 bg-white px-3 py-1 text-xs font-medium hover:bg-gray-50">Open</button>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {canStart && (
        <button onClick={open} className="mt-5 rounded-md bg-wine-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-wine-800">
          {!student ? 'Preview quiz' : left === 0 ? `Start attempt 1 of ${QUIZ_ATTEMPTS}` : used ? `Start attempt ${used + 1} of ${QUIZ_ATTEMPTS}` : 'Start quiz'}
        </button>
      )}
      {student && att?.passed && (
        <button onClick={open} className="mt-5 rounded-md border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
          Review answers
        </button>
      )}
      {canStart && <p className="mt-3 text-xs text-gray-500">The quiz opens in a new tab. Come back here when you finish.</p>}
    </div>
  );
}

function ItemBody({ item, progress, student, studentId, program, teacherId, onImage, onChanged, onChecked, onPlayed, onOpen }) {
  switch (item.item_type) {
    case 'video': {
      const url = getYouTubeEmbedUrl(item.video_url);
      return (
        <div className="space-y-6">
          {url ? (
            <div className="aspect-video overflow-hidden rounded-lg bg-gray-900">
              <iframe src={url} title={item.title} className="h-full w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
            </div>
          ) : <p className="text-gray-600">The video link is missing.</p>}
          {hasText(item.content) && <Prose html={item.content} onImage={onImage} />}
        </div>
      );
    }
    case 'pdf':
      return (item.attachments || []).length
        ? <div className="lesson-content-protected"><LessonPdfs key={item.id} attachments={item.attachments} openFirst /></div>
        : <p className="text-gray-600">No file has been added yet.</p>;
    case 'quiz':
      return <QuizBody item={item} progress={progress} student={student} onOpen={onOpen} />;
    case 'recitation':
      if (!item.recitation_sura) return <p className="text-gray-600">The passage has not been set yet.</p>;
      if (!student) {
        return (
          <div className="space-y-4">
            <p className="text-gray-600">{passageLabel(item.recitation_sura, item.recitation_aya_from, item.recitation_aya_to)}. Students record this passage here and send it to their teacher.</p>
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-6"><PassageView rec={{ sura: item.recitation_sura, aya_from: item.recitation_aya_from, aya_to: item.recitation_aya_to }} /></div>
          </div>
        );
      }
      return <RecitationPractice key={item.id} item={item} studentId={studentId} programId={program} teacherId={teacherId} allowChoose={false} onSubmitted={onChanged} />;
    case 'play':
      return <PlayItem key={item.id} item={item} saved={progress?.playByItem?.[item.id]} student={student} onSaved={onPlayed} />;
    case 'check':
      return <SelfCheck key={item.id} item={item} saved={progress?.checkByItem?.[item.id]} student={student} onSaved={onChecked} />;
    default:
      if (isFullHtml(item)) return <div className="lesson-content-protected"><FullHtml item={item} /></div>;
      return hasText(item.content)
        ? <div className="lesson-content-protected"><Prose html={item.content} onImage={onImage} /></div>
        : <p className="text-gray-600">No content yet.</p>;
  }
}

const LESSON_CSS = `
  @media print { body { display: none !important; } }
  .lesson-content-protected * { user-select: none !important; -webkit-user-select: none !important; -webkit-touch-callout: none !important; }
  .lesson-callouts p, .lesson-callouts li, .lesson-callouts blockquote, .lesson-callouts figcaption { font-family: 'Lora', Georgia, Cambria, 'Times New Roman', serif; }
  .lesson-callouts [dir="rtl"], .lesson-callouts code, .lesson-callouts pre { font-family: revert; }
  .lesson-callouts .verse {
    font-family: 'KFGQPC Hafs', 'Noto Naskh Arabic', 'Amiri Quran', 'Traditional Arabic', serif !important;
    font-size: 28px !important; line-height: 2 !important; text-align: center; direction: rtl;
    padding: 16px 20px; margin: 20px 0; border-radius: 8px; background: #f9fafb; color: #111827;
  }
  .lesson-callouts .arabic-prose {
    font-family: 'Noto Naskh Arabic', 'Amiri Quran', 'Traditional Arabic', serif !important;
    font-size: 1.25rem !important; line-height: 2 !important; direction: rtl; text-align: right;
  }
  .lesson-callouts .tip {
    --c-accent: #67262f; --c-tint: #fbf3f4; --c-label: #67262f; --c-name: 'Note';
    margin: 1.5rem 0; padding: 0.9rem 1.1rem; border-left: 4px solid var(--c-accent); border-radius: 6px; background: var(--c-tint);
  }
  .lesson-callouts .tip.tip-key { --c-accent: #475569; --c-tint: #f1f5f9; --c-label: #334155; --c-name: 'Key terms'; }
  .lesson-callouts .tip.tip-warning { --c-accent: #d97706; --c-tint: #fffbeb; --c-label: #b45309; --c-name: 'Caution'; }
  .lesson-callouts .tip::before {
    content: var(--c-name); display: block; font-family: Inter, system-ui, sans-serif; font-size: 0.8rem; font-weight: 600;
    color: var(--c-label); margin-bottom: 0.35rem;
  }
  .lesson-callouts .tip > :first-of-type { margin-top: 0; }
  .lesson-callouts .tip > :last-child { margin-bottom: 0; }
`;
