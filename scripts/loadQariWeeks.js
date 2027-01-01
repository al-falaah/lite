// Add the QARI weekly lessons to the portal as drafts.
//
//   node scripts/publishWeek.js login          sign in (once, in a browser window)
//   node scripts/loadQariWeeks.js 1-9          preview; writes nothing to the portal
//   node scripts/loadQariWeeks.js 1-9 --go     add weeks 1 to 9 as drafts
//
// Lessons come from qari/v3/portal_weeks.json (made by qari/v3/portal.py). The PDF of
// each week's slides comes from qari/slides/pdf/QARI-Week-NN.pdf (or --slides "folder").
// A week that already has any item is left alone. Nothing is published: a person does that
// in the lesson builder.

import { parseArgs } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { portalSession } from './_lib/portalSession.js';
import { stampCopyright } from '../src/utils/pdfStamp.js';
import { PROGRAMS } from '../src/config/programs.js';

const PROGRAM = 'qari';
const WEEKS = 52;
// As in TMP, the slides are the lesson and carry the week's title. A week that also has a
// written lesson shows them after it.
const slidesItem = (w) => (w.items.some((i) => i.item_type === 'text')
  ? { title: 'Lesson slides', position: 15, due_rule: 'none' }
  : { title: w.title, position: 10, due_rule: 'before_next_main_class' });
const ok = ({ data, error }) => { if (error) throw error; return data; };

export function parseWeeks(text) {
  const m = /^(\d+)(?:-(\d+))?$/.exec(text || '');
  const from = m ? Number(m[1]) : 0;
  const to = m?.[2] ? Number(m[2]) : from;
  if (from < 1 || to > WEEKS || to < from) throw new Error('Give a week or a range, such as 1 or 1-9.');
  return [from, to];
}

export async function loadWeeks({ supabase, userId, weeks, from, to, courseTitle, slides, go, log = console.log }) {
  const courses = ok(await supabase.from('lesson_courses').select('id, title, week_count').eq('program_id', PROGRAM));
  const found = courses.filter((c) => !courseTitle || c.title.trim() === courseTitle);
  if (found.length !== 1) throw new Error(`Found ${found.length} QARI courses${courses.length ? `: ${courses.map((c) => c.title.trim()).join(', ')}. Give one with --course` : ''}.`);
  const course = found[0];
  const items = ok(await supabase.from('lesson_chapters').select('id, week_number, chapter_number').eq('course_id', course.id));
  const taken = new Set(items.map((i) => i.week_number));
  const todo = weeks.filter((w) => w.week >= from && w.week <= to);
  const add = todo.filter((w) => !taken.has(w.week));
  log(`${course.title.trim()} · ${course.week_count || 0} weeks now`);
  todo.forEach((w) => log(taken.has(w.week) ? `Week ${w.week}: already has items, left alone` : `Week ${w.week}: ${w.title} · ${[...w.items, { ...slidesItem(w), item_type: 'slides (pdf)' }].sort((a, b) => a.position - b.position).map((i) => i.item_type).join(', ')}`));
  if (!add.length) { log('Nothing to add.'); return 0; }
  const pdfOf = (w) => path.join(slides, `QARI-Week-${String(w.week).padStart(2, '0')}.pdf`);
  const missing = add.filter((w) => !existsSync(pdfOf(w)));
  if (missing.length) throw new Error(`No slides PDF in ${slides} for week ${missing.map((w) => w.week).join(', ')}.`);
  if (!go) { log(`\nPreview only. Add --go to add ${add.length} weeks as drafts.`); return 0; }

  let number = Math.max(0, ...items.map((i) => i.chapter_number || 0));
  const stamp = Date.now().toString(36);
  const withSlides = add.map((w) => ({ ...w, slidesId: randomUUID() }));
  const rows = withSlides.flatMap((w) => [...w.items, { ...slidesItem(w), id: w.slidesId, item_type: 'pdf', content: '' }].map((i, n) => {
    number += 1;
    return {
      id: i.id ?? randomUUID(),
      attachments: [],
      course_id: course.id,
      title: i.title,
      slug: `qari-week-${w.week}-${n + 1}-${stamp}`,
      chapter_number: number,
      content: i.content,
      is_published: false,
      is_overview: false,
      week_number: w.week,
      milestone_index: PROGRAMS[PROGRAM].milestones.find((m) => w.week >= m.weekStart && w.week <= m.weekEnd)?.id ?? null,
      item_type: i.item_type,
      position: i.position,
      due_rule: i.due_rule,
      created_by: userId,
      recitation_sura: i.recitation_sura ?? null,
      recitation_aya_from: i.recitation_aya_from ?? null,
      recitation_aya_to: i.recitation_aya_to ?? null,
    };
  }));
  // The files go up first. The items are one request, so either every item is added or none is.
  const files = [];
  let made;
  try {
    for (const w of withSlides) {
      const bytes = await stampCopyright(new Uint8Array(readFileSync(pdfOf(w))), { title: `QARI Week ${w.week}` });
      const name = `QARI-Week-${String(w.week).padStart(2, '0')}`;
      const file = `${w.slidesId}/${Date.now()}-${name}.pdf`;
      ok(await supabase.storage.from('lesson-pdfs').upload(file, bytes, { contentType: 'application/pdf' }));
      files.push(file);
      rows.find((r) => r.id === w.slidesId).attachments = [{ path: file, name, size: bytes.length, uploaded_at: new Date().toISOString() }];
    }
    made = ok(await supabase.from('lesson_chapters').insert(rows).select('id'));
  } catch (e) {
    if (files.length) {
      const { data } = await supabase.storage.from('lesson-pdfs').remove(files);
      if ((data?.length || 0) < files.length) log(`Nothing was added. Could not remove the uploaded files: ${files.join(', ')}`);
    }
    throw e;
  }
  if (made.length !== rows.length) throw new Error(`Only ${made.length} of ${rows.length} items were confirmed. Check the lesson builder.`);
  const last = Math.max(...add.map((w) => w.week));
  if ((course.week_count || 0) < last) ok(await supabase.from('lesson_courses').update({ week_count: last }).eq('id', course.id).select('id').single());
  log(`\nAdded ${made.length} drafts in ${add.length} weeks. Students see nothing until they are published.`);
  return made.length;
}

async function main() {
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { go: { type: 'boolean', default: false }, course: { type: 'string' }, slides: { type: 'string' } } });
  const [from, to] = parseWeeks(positionals[0]);
  const weeks = JSON.parse(readFileSync(new URL('../qari/v3/portal_weeks.json', import.meta.url), 'utf8'));
  const { supabase, userId } = await portalSession();
  await loadWeeks({ supabase, userId, weeks, from, to, courseTitle: o.course, slides: o.slides || fileURLToPath(new URL('../qari/slides/pdf', import.meta.url)), go: o.go });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
