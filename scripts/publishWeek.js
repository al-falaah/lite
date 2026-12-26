// Add a finished TMP week (slides, quiz, recitation task) to the portal as drafts.
//
//   node scripts/publishWeek.js login                 sign in (once, in a browser window)
//   node scripts/publishWeek.js show                  list the course's weeks and items
//   node scripts/publishWeek.js 4 --title "…"         preview; writes nothing to the portal
//   node scripts/publishWeek.js 4 --title "…" --go    add the drafts
//
// Options:
//   --title "…"        name of the PDF item (the quiz is "<title> Quiz")
//   --quiz-title "…"   a different name for the quiz
//   --recite 11:3-4    passage for the recitation task; left out if not given. Give it
//                      twice for two tasks, each named after its sūrah
//   --note "…"         instructions for the recitation task
//   --only pdf,quiz    add only these (pdf, quiz, recitation)
//   --course "TMP"     course title
//   --optional         the week's optional lesson (no due date, no recitation task);
//                      its titles must include "(Optional)"
//   --folder "…"       the TMP teaching folder
//   --replace          put the updated slides in place of the week's PDF, keeping its
//                      title, published state and students' progress; nothing else is
//                      changed. Also previews unless --go is given
//   --remake-pdf       export the slides again over an existing PDF handout
//
// Files: Lesson notes/TMP-Week-NN-*.pptx and Quizzes/TMP-Week-NN-Quiz.xlsx. The
// optional lesson has TMP-Week-NN-Optional-*.pptx and TMP-Week-NN-Optional-Quiz.xlsx. The
// PDF is saved in PDF Handouts. Slides are exported by PowerPoint (Windows), so
// the Arabic fonts match. Nothing already in the week is changed: if it has an
// item of the same type (for an optional lesson, the same title), the command
// stops, unless --replace is given. Publishing is done by a person in the lesson
// builder.

import { parseArgs } from 'node:util';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { PDFDocument } from 'pdf-lib';
import { portalSession } from './_lib/portalSession.js';
import { prepareDeckForPdf } from './_lib/prepareDeckForPdf.js';
import { fromRows, questionIssues, LETTERS } from '../src/utils/questionImport.js';
import { stampCopyright } from '../src/utils/pdfStamp.js';
import { AYAH_COUNTS, SURAH_NAMES } from '../src/utils/quran.js';
import { PROGRAMS } from '../src/config/programs.js';

const PROGRAM = 'tajweed';
const TYPES = ['pdf', 'quiz', 'recitation'];
const POSITION = { pdf: 10, quiz: 20, recitation: 30 };
const OPTIONAL_AFTER = 100; // optional lessons sit after the week's main items
const isOptional = (i) => i.title.includes('(Optional)');
const DUE = 'before_next_main_class'; // as in the course's existing weeks
const MAX_PDF = 50 * 1024 * 1024; // the bucket's limit

const stop = (msg) => { throw new Error(msg); };
const ok = ({ data, error }) => { if (error) throw error; return data; };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function findDeck(folder, week, optional) {
  const dir = path.join(folder, 'Lesson notes');
  const found = readdirSync(dir).filter((f) => f.startsWith(`TMP-Week-${week}-`) && /\.pptx$/i.test(f)
    && !/\[(Autosaved|Recovered)\]/i.test(f) && /-Optional-/i.test(f) === optional);
  if (found.length !== 1) stop(found.length ? `More than one deck for week ${week}: ${found.join(', ')}` : `No deck for week ${week} in ${dir}`);
  return path.join(dir, found[0]);
}

// Paths go in as environment variables, so no file name is run as code. A
// PowerPoint the user already has open is left open.
function exportPdf(deck, pdf) {
  const script = `
$ErrorActionPreference = 'Stop'
$wasOpen = [bool](Get-Process POWERPNT -ErrorAction SilentlyContinue)
$app = New-Object -ComObject PowerPoint.Application
try {
  $deck = $app.Presentations.Open($env:DECK_PATH, -1, 0, 0)
  try { $deck.SaveAs($env:PDF_PATH, 32) } finally { $deck.Close() }
} finally { if (-not $wasOpen -and $app.Presentations.Count -eq 0) { $app.Quit() } }`;
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: { ...process.env, DECK_PATH: deck, PDF_PATH: pdf }, timeout: 180000, stdio: ['ignore', 'ignore', 'inherit'],
  });
}

// Export a corrected copy (see prepareDeckForPdf); the deck itself is not changed.
function exportFixed(deck, pdf) {
  const { bytes, spaced, ended } = prepareDeckForPdf(new Uint8Array(readFileSync(deck)));
  const dir = mkdtempSync(path.join(tmpdir(), 'tmp-week-'));
  try {
    const copy = path.join(dir, path.basename(deck));
    writeFileSync(copy, bytes);
    exportPdf(copy, pdf);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  return [
    spaced.length && `Arabic spacing corrected on slides ${spaced.join(', ')}`,
    ended.length && `end of the animation shown on slides ${ended.join(', ')}`,
  ].filter(Boolean);
}

async function preparePdf(folder, week, title, { remake, optional }) {
  const deck = findDeck(folder, week, optional);
  const name = path.basename(deck).replace(/\.pptx$/i, '');
  const pdf = path.join(folder, 'PDF Handouts', `${name}.pdf`);
  const exists = existsSync(pdf);
  if (exists && !remake && statSync(pdf).mtimeMs < statSync(deck).mtimeMs) {
    stop(`The slides are newer than ${pdf}. Add --remake-pdf to export them again over it.`);
  }
  const fixed = !exists || remake ? exportFixed(deck, pdf) : [];
  const source = readFileSync(pdf);
  const pages = (await PDFDocument.load(source, { updateMetadata: false })).getPageCount();
  const bytes = await stampCopyright(new Uint8Array(source), { title });
  if (bytes.length > MAX_PDF) stop('The PDF is over the 50 MB limit.');
  return { name, pdf, pages, bytes, made: !exists || remake, fixed };
}

function prepareQuiz(folder, week, optional) {
  const file = path.join(folder, 'Quizzes', `TMP-Week-${week}-${optional ? 'Optional-' : ''}Quiz.xlsx`);
  if (!existsSync(file)) stop(`No quiz at ${file}`);
  const wb = XLSX.read(readFileSync(file));
  const questions = fromRows(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false }));
  if (!questions.length) stop(`No questions found in ${file}`);
  const bad = questions.flatMap((q, i) => {
    const issues = questionIssues(q, ['mcq', 'true_false']);
    return issues.length ? [`  Question ${i + 1}: ${issues.join(', ')}`] : [];
  });
  if (bad.length) stop(`Fix the quiz first:\n${bad.join('\n')}`);
  return { file, questions };
}

function preparePassage(value) {
  const m = /^(\d+):(\d+)(?:-(\d+))?$/.exec(value);
  if (!m) stop('Write the passage as sūrah:from-to, for example 11:3-4.');
  const [sura, from, to] = [+m[1], +m[2], +(m[3] || m[2])];
  if (!(sura >= 1 && sura <= 114) || from < 1 || to < from || to > AYAH_COUNTS[sura]) stop(`There is no passage ${value}.`);
  return { sura, from, to };
}

async function loadCourse(supabase, title) {
  const courses = ok(await supabase.from('lesson_courses').select('id, title, week_count').eq('program_id', PROGRAM));
  const found = courses.filter((c) => c.title.trim() === title.trim());
  if (found.length !== 1) stop(`Course "${title}" not found. TMP courses: ${courses.map((c) => c.title.trim()).join(', ')}`);
  const items = ok(await supabase.from('lesson_chapters')
    .select('id, week_number, position, chapter_number, item_type, title, is_published, is_overview, attachments, recitation_sura, recitation_aya_from, recitation_aya_to')
    .eq('course_id', found[0].id).order('week_number').order('position'));
  return { course: found[0], items };
}

const describe = (i) => `${i.is_overview ? 'Overview' : `Week ${i.week_number ?? '–'}`} · ${i.item_type} · ${i.title}${i.recitation_sura ? ` (${i.recitation_sura}:${i.recitation_aya_from}-${i.recitation_aya_to})` : ''} · ${i.is_published ? 'published' : 'draft'}`;

async function addDrafts({ supabase, userId, course, items, week, plan }) {
  const milestone = PROGRAMS[PROGRAM].milestones.find((m) => week >= m.weekStart && week <= m.weekEnd)?.id || null;
  const last = Math.max(0, ...items.filter((i) => i.week_number === week && isOptional(i) === plan[0].optional).map((i) => i.position ?? 0), plan[0].optional ? OPTIONAL_AFTER : 0);
  let number = Math.max(0, ...items.map((i) => i.chapter_number));
  const madeItems = [];
  const madeFiles = [];
  try {
    for (const p of plan) {
      number += 1;
      const row = ok(await supabase.from('lesson_chapters').insert({
        course_id: course.id,
        title: p.title,
        slug: `week-${week}-${p.type}-${Date.now().toString(36)}`,
        chapter_number: number,
        content: p.note ? `<p>${esc(p.note)}</p>` : '',
        is_published: false,
        week_number: week,
        is_overview: false,
        milestone_index: milestone,
        item_type: p.type,
        position: last + POSITION[p.type] + (p.after || 0),
        due_rule: p.optional ? 'none' : DUE,
        created_by: userId,
        ...(p.passage && { recitation_sura: p.passage.sura, recitation_aya_from: p.passage.from, recitation_aya_to: p.passage.to }),
      }).select('id').single());
      madeItems.push(row.id);

      if (p.pdf) {
        const file = `${row.id}/${Date.now()}-${p.pdf.name.replace(/[^\w.-]+/g, '-')}.pdf`;
        ok(await supabase.storage.from('lesson-pdfs').upload(file, p.pdf.bytes, { contentType: 'application/pdf' }));
        madeFiles.push(file);
        ok(await supabase.from('lesson_chapters').update({
          attachments: [{ path: file, name: p.pdf.name, size: p.pdf.bytes.length, uploaded_at: new Date().toISOString() }],
        }).eq('id', row.id).select('id').single());
      }
      if (p.quiz) {
        const quiz = ok(await supabase.from('lesson_quizzes').insert({
          chapter_id: row.id, title: p.title, passing_score: 7, shuffle_questions: true, shuffle_options: true, is_published: false, created_by: userId,
        }).select('id').single());
        ok(await supabase.from('quiz_questions').insert(p.quiz.questions.map((q, i) => ({
          quiz_id: quiz.id,
          question_number: i + 1,
          question: q.text.trim(),
          options: q.options.map((o, j) => `${LETTERS[j]}. ${o}`),
          correct_answer: q.correct,
          explanation: q.explanation || null,
          difficulty: q.difficulty,
          section_tag: q.section || null,
        }))));
      }
    }
    if ((course.week_count || 0) < week) {
      ok(await supabase.from('lesson_courses').update({ week_count: week }).eq('id', course.id).select('id').single());
    }
  } catch (e) {
    // Take back only what this run added.
    const undo = [];
    if (madeFiles.length) undo.push(await supabase.storage.from('lesson-pdfs').remove(madeFiles));
    if (madeItems.length) undo.push(await supabase.from('lesson_chapters').delete().in('id', madeItems));
    const failed = undo.some((r) => r.error);
    throw new Error(`Could not add the week: ${e.message}. ${failed ? 'Some drafts may be left; check the lesson builder.' : 'Nothing was left behind.'}`, { cause: e });
  }
}

// Swap the file only once the new one is stored and reads back correctly.
async function replacePdf({ supabase, item, pdf }) {
  const bucket = supabase.storage.from('lesson-pdfs');
  const old = item.attachments.find((a) => a.name === pdf.name);
  const file = `${item.id}/${Date.now()}-${pdf.name.replace(/[^\w.-]+/g, '-')}.pdf`;
  ok(await bucket.upload(file, pdf.bytes, { contentType: 'application/pdf' }));
  try {
    const back = ok(await bucket.download(file));
    if (!Buffer.from(await back.arrayBuffer()).equals(Buffer.from(pdf.bytes))) stop('The new PDF did not read back correctly');
    const next = item.attachments.map((a) => (a === old ? { path: file, name: pdf.name, size: pdf.bytes.length, uploaded_at: new Date().toISOString() } : a));
    ok(await supabase.from('lesson_chapters').update({ attachments: next }).eq('id', item.id).select('id').single());
  } catch (e) {
    await bucket.remove([file]);
    throw new Error(`${e.message}. The lesson still has the old PDF.`, { cause: e });
  }
  const { error } = await bucket.remove([old.path]);
  if (error) console.warn('The new PDF is in place, but the old file could not be deleted.');
}

async function replaceWeek(o, week, nn) {
  const { supabase } = await portalSession();
  const { course, items } = await loadCourse(supabase, o.course);
  const name = path.basename(findDeck(o.folder, nn, o.optional)).replace(/\.pptx$/i, '');
  const found = items.filter((i) => i.week_number === week && (i.attachments || []).filter((a) => a.name === name).length === 1);
  if (found.length !== 1) stop(`Week ${week} of ${course.title.trim()} has no single PDF named ${name}. Nothing was changed.`);
  const pdf = await preparePdf(o.folder, nn, found[0].title, { remake: o['remake-pdf'], optional: o.optional });
  console.log(`${course.title.trim()} · ${describe(found[0])}\n  ${pdf.pages} pages${pdf.fixed.map((f) => `, ${f}`).join('')}`);
  if (!o.go) { console.log('  Preview only. Add --go to replace the PDF.'); return; }
  await replacePdf({ supabase, item: found[0], pdf });
  console.log('  Replaced.');
}

async function main() {
  const { values: o, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      title: { type: 'string' }, 'quiz-title': { type: 'string' }, recite: { type: 'string', multiple: true, default: [] }, note: { type: 'string' },
      only: { type: 'string', default: TYPES.join(',') }, course: { type: 'string', default: 'TMP' },
      folder: { type: 'string', default: path.join(process.env.OneDrive || path.join(homedir(), 'OneDrive'), 'Documents', 'TFTMadrasah', 'Teaching', 'TMP') },
      'remake-pdf': { type: 'boolean', default: false }, optional: { type: 'boolean', default: false }, replace: { type: 'boolean', default: false }, go: { type: 'boolean', default: false },
    },
  });
  const cmd = positionals[0];
  if (cmd === 'login') { await portalSession({ login: true }); console.log('Signed in.'); return; }

  if (cmd === 'show') {
    const { supabase } = await portalSession();
    const { course, items } = await loadCourse(supabase, o.course);
    console.log(`${course.title.trim()} · ${course.week_count} weeks`);
    items.forEach((i) => console.log(describe(i)));
    return;
  }

  const week = Number(cmd);
  if (!Number.isInteger(week) || week < 1 || week > 24) stop('Give a week from 1 to 24, or login, or show.');
  const only = o.only.split(',').map((s) => s.trim());
  const unknown = only.filter((t) => !TYPES.includes(t));
  if (unknown.length) stop(`Unknown item type: ${unknown.join(', ')}`);
  if (o.optional && o.recite.length) stop('An optional lesson has no recitation task.');
  const nn = String(week).padStart(2, '0');
  if (o.replace) { await replaceWeek(o, week, nn); return; }
  const plan = [];

  if (only.includes('pdf')) {
    if (!o.title) stop('Give the week a --title.');
    plan.push({ type: 'pdf', title: o.title, pdf: await preparePdf(o.folder, nn, o.title, { remake: o['remake-pdf'], optional: o.optional }) });
  }
  if (only.includes('quiz')) {
    const title = o['quiz-title'] || (o.title && `${o.title} Quiz`) || stop('Give a --quiz-title.');
    plan.push({ type: 'quiz', title, quiz: prepareQuiz(o.folder, nn, o.optional) });
  }
  if (only.includes('recitation')) {
    o.recite.map(preparePassage).forEach((passage, i, all) => plan.push({
      type: 'recitation',
      title: `Recitation Task ${week}${all.length > 1 ? ` - ${SURAH_NAMES[passage.sura]}` : ''}`,
      passage,
      note: o.note,
      after: i,
    }));
  }
  plan.forEach((p) => { p.optional = o.optional; });
  if (o.optional && !plan.every(isOptional)) stop('Put "(Optional)" in the titles of an optional lesson.');
  if (!plan.length) stop('Nothing to add. For a recitation task, give --recite.');

  const { supabase, userId } = await portalSession();
  const { course, items } = await loadCourse(supabase, o.course);
  const clash = items.filter((i) => i.week_number === week && plan.some((p) => p.type === i.item_type && (o.optional ? p.title === i.title : !isOptional(i))));
  if (clash.length) stop(`Week ${week} already has:\n${clash.map((i) => `  ${describe(i)}`).join('\n')}\nNothing was changed.`);

  console.log(`${course.title.trim()} · Week ${week}${(course.week_count || 0) < week ? ` (the course goes from ${course.week_count || 0} to ${week} weeks)` : ''}`);
  plan.forEach((p) => {
    console.log(`\n${p.type}: ${p.title}${p.optional ? ' · optional, no due date' : ''}`);
    if (p.pdf) console.log(`  ${p.pdf.pages} pages, ${(p.pdf.bytes.length / 1048576).toFixed(1)} MB${p.pdf.made ? ', exported now' : ''}${p.pdf.fixed.map((f) => `, ${f}`).join('')}\n  ${p.pdf.pdf}`);
    if (p.quiz) p.quiz.questions.forEach((q, i) => console.log(`  ${i + 1}. ${q.text}\n     Answer ${q.correct}: ${q.options[LETTERS.indexOf(q.correct)]}`));
    if (p.passage) console.log(`  ${SURAH_NAMES[p.passage.sura]} ${p.passage.sura}:${p.passage.from}-${p.passage.to}${p.note ? `\n  ${p.note}` : ''}`);
  });
  if (only.includes('recitation') && !o.recite.length && !o.optional) console.log('\nNo recitation task: no passage given.');
  if (!o.go) { console.log('\nPreview only. Add --go to add these as drafts.'); return; }

  await addDrafts({ supabase, userId, course, items, week, plan });
  const after = await loadCourse(supabase, o.course);
  console.log('\nAdded as drafts. The week now has:');
  after.items.filter((i) => i.week_number === week).forEach((i) => console.log(`  ${describe(i)}`));
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
