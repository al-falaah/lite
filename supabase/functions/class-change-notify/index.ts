// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Class changes, absences and leave (owner, 2026-12-20): email the other side.
//   - a student's reschedule or absence request: their teacher;
//   - the teacher's decision on it, or a class the teacher moved: the student;
//   - a teacher's leave: each of their students with a class during it.
// The caller must be the student or teacher on the row (or an admin), and the row must have been
// created or decided in the last 15 minutes, so old rows cannot be re-sent.
//
// POST { type: 'change' | 'absence' | 'leave', id: uuid }
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendEmail } from '../_shared/email.ts'
import { renderEmail, esc, p, details, panel, button, signoff, SITE } from '../_shared/layout.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const NZ = 'Pacific/Auckland'
const PROGRAM = { essentials: 'Essential Arabic & Islamic Studies', tajweed: 'Tajweed Mastery Program', qari: "Qur'an & Arabic Reading Literacy" }
const FRESH = 15 * 60 * 1000

// "Thu 24 Dec, 7:00 pm", in the reader's time zone, with NZ time alongside when different.
function when(iso: string, tz: string) {
  const d = new Date(iso)
  const zone = tz || NZ
  const main = `${d.toLocaleDateString('en-NZ', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-NZ', { timeZone: zone, hour: 'numeric', minute: '2-digit' })}`
  if (zone === NZ) return main
  return `${main} <span style="color:#6b7280">(${esc(zone.replace(/_/g, ' '))} time; ${d.toLocaleString('en-NZ', { timeZone: NZ, weekday: 'short', hour: 'numeric', minute: '2-digit' })} in New Zealand)</span>`
}
// "Wednesdays, 7:00 pm (New Zealand time)"
function weekly(day: string, time: string) {
  const [h, m] = String(time || '').split(':').map(Number)
  const t = new Date(Date.UTC(2000, 0, 1, h || 0, m || 0)).toLocaleTimeString('en-NZ', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' })
  return `${esc(day)}s, ${t} (New Zealand time)`
}
const dateOnly = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString('en-NZ', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
const range = (a: string, b: string) => (a === b ? dateOnly(a) : `${dateOnly(a)} to ${dateOnly(b)}`)
const classLabel = (c) => `${c.class_type === 'main' ? 'Main' : c.class_type === 'short' ? 'Short' : 'Make-up'} class${c.week ? `, week ${c.week}` : ''}`

function changeRows(c, tz: string) {
  if (c.kind === 'one') {
    return [[esc(classLabel(c)), `${when(c.new_at, tz)}${c.old_at ? `<br><span style="color:#6b7280;font-size:13px">Was ${when(c.old_at, tz)}</span>` : ''}`]]
  }
  return [[esc(`${c.class_type === 'main' ? 'Main' : 'Short'} classes from week ${c.week}`),
    `${weekly(c.new_day, c.new_time)}${c.old_day ? `<br><span style="color:#6b7280;font-size:13px">Was ${weekly(c.old_day, c.old_time)}</span>` : ''}`]]
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const { data: { user } } = await admin.auth.getUser(jwt)
    if (!user) return json({ error: 'Not signed in' }, 401)
    const { type, id } = await req.json()
    if (!['change', 'absence', 'leave'].includes(type) || !id) return json({ error: 'Bad request' }, 400)

    const { data: prof } = await admin.from('profiles').select('is_admin').eq('id', user.id).maybeSingle()
    const isAdmin = !!prof?.is_admin
    const email = (user.email || '').toLowerCase()
    const isPerson = (row) => row && (row.auth_user_id === user.id || (!row.auth_user_id && email && (row.email || '').toLowerCase() === email))
    const teacherFor = async (studentId: string, program?: string) => {
      let q = admin.from('teacher_student_assignments').select('teacher_id, program, assigned_at').eq('student_id', studentId).eq('status', 'assigned')
      if (program) q = q.eq('program', program)
      const { data } = await q.order('assigned_at', { ascending: false }).limit(1)
      if (!data?.[0]) return null
      const { data: t } = await admin.from('teachers').select('id, full_name, email, timezone, auth_user_id').eq('id', data[0].teacher_id).maybeSingle()
      return t
    }
    const fresh = (row) => [row.created_at, row.decided_at].some((t) => t && Date.now() - new Date(t).getTime() < FRESH)
    let sent = 0
    const send = async (to: string, subject: string, heading: string, body: string) => {
      if (!to) return
      const r = await sendEmail({ to, subject, html: renderEmail({ preheader: subject, heading, body: body + signoff() }) })
      if (r.success) sent += 1
    }
    const noteBlock = (label: string, note?: string) => (note?.trim() ? p(`<b>${esc(label)}</b>`) + panel(esc(note.trim()).replace(/\n/g, '<br>')) : '')

    if (type === 'change') {
      const { data: c } = await admin.from('class_changes').select('*').eq('id', id).maybeSingle()
      if (!c || !fresh(c)) return json({ error: 'Not found' }, 404)
      const { data: s } = await admin.from('students').select('full_name, email, timezone, auth_user_id').eq('id', c.student_id).maybeSingle()
      const t = await teacherFor(c.student_id, c.program)
      if (!(isAdmin || isPerson(s) || isPerson(t))) return json({ error: 'Not allowed' }, 403)
      const programName = PROGRAM[c.program] || c.program
      if (c.status === 'pending') {
        // Student's request: to the teacher.
        await send(t?.email, `Reschedule request: ${s?.full_name}`, 'Reschedule request',
          p(`<b>${esc(s?.full_name)}</b> (${esc(programName)}) asks to ${c.kind === 'one' ? 'move a class' : 'change their regular class time'}:`)
          + details(changeRows(c, t?.timezone || NZ))
          + noteBlock('Reason', c.note)
          + p('Approve or decline it in the teacher portal. Until then the class stays at its current time.', { muted: true, small: true })
          + button('Open requests', `${SITE}/teacher?tab=leave`))
      } else {
        // Decision, or a class the teacher moved: to the student.
        const moved = c.requested_by === 'teacher'
        const ok = c.status === 'approved'
        const heading = moved ? 'Class time changed' : ok ? 'Reschedule approved' : 'Reschedule declined'
        const intro = moved
          ? `Assalāmu ʿalaykum ${esc(s?.full_name)}, your teacher${t ? `, ${esc(t.full_name)},` : ''} has moved your ${esc(programName)} class:`
          : ok ? `Assalāmu ʿalaykum ${esc(s?.full_name)}, your teacher has approved your request. The new time is:`
            : `Assalāmu ʿalaykum ${esc(s?.full_name)}, your teacher was unable to approve your request. Your class stays at its current time. You asked for:`
        await send(s?.email, `${heading}: ${programName}`, heading,
          p(intro)
          + details(changeRows(c, s?.timezone || NZ))
          + (moved ? noteBlock('Note from your teacher', c.note) : '')
          + (!ok ? p('You can message your teacher in the student portal to agree on another time.', { muted: true, small: true }) : '')
          + button('Open the student portal', `${SITE}/student`))
      }
      return json({ sent })
    }

    const { data: r } = await admin.from('time_away').select('*').eq('id', id).maybeSingle()
    if (!r || !fresh(r)) return json({ error: 'Not found' }, 404)

    if (type === 'absence') {
      if (!r.student_id) return json({ error: 'Bad request' }, 400)
      const { data: s } = await admin.from('students').select('full_name, email, timezone, auth_user_id').eq('id', r.student_id).maybeSingle()
      const t = await teacherFor(r.student_id)
      if (!(isAdmin || isPerson(s) || isPerson(t))) return json({ error: 'Not allowed' }, 403)
      if (r.status === 'pending') {
        await send(t?.email, `Absence request: ${s?.full_name}`, 'Absence request',
          p(`<b>${esc(s?.full_name)}</b> has requested an absence:`)
          + details([['Dates', esc(range(r.starts_on, r.ends_on))]])
          + noteBlock('Reason', r.note)
          + p('If you approve it, their classes in this time move one week later. No lessons are missed.', { muted: true, small: true })
          + button('Open requests', `${SITE}/teacher?tab=leave`))
      } else {
        const ok = r.status === 'approved'
        await send(s?.email, `Absence ${ok ? 'approved' : 'declined'}`, `Absence ${ok ? 'approved' : 'declined'}`,
          p(`Assalāmu ʿalaykum ${esc(s?.full_name)}, your teacher has ${ok ? 'approved' : 'declined'} your absence request.`)
          + details([['Dates', esc(range(r.starts_on, r.ends_on))]])
          + p(ok ? 'Your classes in this time move one week later. No lessons are missed.' : 'Your classes stay as they are. You can message your teacher in the student portal.', { muted: true, small: true })
          + button('Open the student portal', `${SITE}/student`))
      }
      return json({ sent })
    }

    // Leave: to each of the teacher's students who has a class during it (a class day in the dates,
    // the same rule that moves their classes; owner, 2026-12-20).
    if (!r.teacher_id) return json({ error: 'Bad request' }, 400)
    const { data: t } = await admin.from('teachers').select('full_name, email, auth_user_id').eq('id', r.teacher_id).maybeSingle()
    if (!(isAdmin || isPerson(t))) return json({ error: 'Not allowed' }, 403)
    const { data: asg } = await admin.from('teacher_student_assignments').select('student_id, program').eq('teacher_id', r.teacher_id).eq('status', 'assigned')
    const taught = new Set((asg || []).map((a) => `${a.student_id}|${a.program}`))
    const leaveDays = new Set<string>()
    for (let d = new Date(`${r.starts_on}T12:00:00Z`); d <= new Date(`${r.ends_on}T12:00:00Z`) && leaveDays.size < 7; d.setUTCDate(d.getUTCDate() + 1)) {
      leaveDays.add(d.toLocaleDateString('en-NZ', { timeZone: 'UTC', weekday: 'long' }).toLowerCase())
    }
    const { data: rows } = taught.size
      ? await admin.from('class_schedules').select('student_id, program, day_of_week')
        .in('student_id', [...new Set((asg || []).map((a) => a.student_id))]).not('status', 'in', '(completed,cancelled)')
      : { data: [] }
    const ids = [...new Set((rows || [])
      .filter((x) => taught.has(`${x.student_id}|${x.program}`) && leaveDays.has(String(x.day_of_week || '').toLowerCase()))
      .map((x) => x.student_id))]
    const { data: students } = ids.length ? await admin.from('students').select('full_name, email').in('id', ids) : { data: [] }
    for (const s of students || []) {
      await send(s.email, 'Your teacher will be away', 'Your teacher will be away',
        p(`Assalāmu ʿalaykum ${esc(s.full_name)}, your teacher, ${esc(t?.full_name)}, will be on leave:`)
        + details([['Dates', esc(range(r.starts_on, r.ends_on))]])
        + noteBlock('Note from your teacher', r.note)
        + p('Any of your classes in this time move one week later. No lessons are missed. The new dates are in the student portal.', { muted: true, small: true })
        + button('Open the student portal', `${SITE}/student`))
    }
    return json({ sent })
  } catch (e) {
    console.error(e)
    return json({ error: 'Could not send' }, 500)
  }
})
