// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Class notices: email the student(s) and their teacher when the office
// places a student, moves or cancels a class, or adds a makeup class.
// Staff only (profiles.is_admin). Times are shown in each person's own time
// zone, with New Zealand time alongside.
//
// POST {
//   kind: 'placed' | 'moved' | 'weekly' | 'cancelled' | 'makeup',
//   studentIds: uuid[], program: string, teacherId?: uuid,
//   items: [{ label, at: ISO, minutes, weekly?: boolean, was?: ISO }],
//   note?: string, link?: string
// }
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
const KINDS = ['placed', 'moved', 'weekly', 'cancelled', 'makeup']

function fmt(iso: string, tz: string, weekly = false, minutes = 0) {
  const d = new Date(iso)
  const zone = tz || NZ
  const time = d.toLocaleTimeString('en-NZ', { timeZone: zone, hour: 'numeric', minute: '2-digit' })
  const day = d.toLocaleDateString('en-NZ', { timeZone: zone, weekday: 'long' })
  const date = d.toLocaleDateString('en-NZ', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' })
  const len = minutes ? ` · ${minutes} min` : ''
  const main = weekly ? `Every ${day}, ${time}${len} <span style="color:#6b7280">(from ${date})</span>` : `${date}, ${time}${len}`
  if (zone === NZ) return main
  const nz = d.toLocaleString('en-NZ', { timeZone: NZ, weekday: 'short', hour: 'numeric', minute: '2-digit' })
  return `${main}<br><span style="color:#6b7280;font-size:13px">${esc(zone.replace(/_/g, ' '))} time · ${nz} in New Zealand</span>`
}

function rows(items, tz) {
  return items.map((i) => [
    esc(i.label),
    `${fmt(i.at, tz, i.weekly, i.minutes)}${i.was ? `<br><span style="color:#6b7280;font-size:13px">Was ${fmt(i.was, tz, i.weekly)}</span>` : ''}`,
  ])
}

const HEADINGS = {
  placed: ['Your class times', 'New student'],
  moved: ['Class time changed', 'Class time changed'],
  weekly: ['Weekly class times changed', 'Weekly class times changed'],
  cancelled: ['Class cancelled', 'Class cancelled'],
  makeup: ['Makeup class added', 'Makeup class added'],
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const url = Deno.env.get('SUPABASE_URL') ?? ''
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')

    // Caller must be signed-in staff.
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const { data: { user } } = await admin.auth.getUser(jwt)
    if (!user) return json({ error: 'Not signed in' }, 401)
    const { data: prof } = await admin.from('profiles').select('is_admin').eq('id', user.id).maybeSingle()
    if (!prof?.is_admin) return json({ error: 'Not allowed' }, 403)

    const { kind, studentIds, program, teacherId, items, note, link } = await req.json()
    if (!KINDS.includes(kind) || !Array.isArray(studentIds) || !studentIds.length || !Array.isArray(items) || !items.length) {
      return json({ error: 'Bad request' }, 400)
    }

    const { data: students } = await admin.from('students').select('id, full_name, email, timezone').in('id', studentIds)
    let tid = teacherId
    if (!tid) {
      const { data: a } = await admin.from('teacher_student_assignments').select('teacher_id')
        .eq('student_id', studentIds[0]).eq('program', program).eq('status', 'assigned').limit(1).maybeSingle()
      tid = a?.teacher_id
    }
    const { data: teacher } = tid ? await admin.from('teachers').select('full_name, email, timezone, meeting_link').eq('id', tid).maybeSingle() : { data: null }
    const classLink = link || teacher?.meeting_link || ''
    const programName = PROGRAM[program] || program
    const noteBlock = note?.trim() ? panel(esc(note.trim()).replace(/\n/g, '<br>')) : ''
    const [studentHeading, teacherHeading] = HEADINGS[kind]
    let sent = 0
    const failed: string[] = []

    for (const s of students || []) {
      if (!s.email) continue
      const tz = s.timezone || NZ
      const intro = {
        placed: `Assalāmu ʿalaykum ${esc(s.full_name)}, your ${esc(programName)} classes${teacher ? ` with ${esc(teacher.full_name)}` : ''} are set.`,
        moved: `Assalāmu ʿalaykum ${esc(s.full_name)}, a ${esc(programName)} class has moved.`,
        weekly: `Assalāmu ʿalaykum ${esc(s.full_name)}, your weekly ${esc(programName)} class times have changed.`,
        cancelled: `Assalāmu ʿalaykum ${esc(s.full_name)}, this ${esc(programName)} class will not take place.`,
        makeup: `Assalāmu ʿalaykum ${esc(s.full_name)}, a makeup class has been added for ${esc(programName)}.`,
      }[kind]
      const html = renderEmail({
        preheader: `${studentHeading}: ${programName}`,
        heading: studentHeading,
        body: p(intro)
          + details(rows(items, tz))
          + noteBlock
          + (classLink && kind !== 'cancelled' ? button('Join class', classLink) : '')
          + p(`Your classes are in the student portal. You can also add them to your phone or computer calendar from there (This week → Add to my calendar).`, { muted: true, small: true })
          + button('Open the student portal', `${SITE}/student`)
          + signoff(),
      })
      const r = await sendEmail({ to: s.email, subject: `${studentHeading}: ${programName}`, html })
      if (r.success) sent += 1; else failed.push(s.email)
    }

    if (teacher?.email) {
      const tz = teacher.timezone || NZ
      const names = (students || []).map((s) => esc(s.full_name)).join(', ')
      const html = renderEmail({
        preheader: `${teacherHeading}: ${names}`,
        heading: teacherHeading,
        body: p(`${kind === 'placed' ? 'New student' : 'Student'}: <b>${names}</b> · ${esc(programName)}.`)
          + details(rows(items, tz))
          + noteBlock
          + p('Your calendar in the teacher portal shows every class.', { muted: true, small: true })
          + button('Open your calendar', `${SITE}/teacher?tab=calendar`)
          + signoff(),
      })
      const r = await sendEmail({ to: teacher.email, subject: `${teacherHeading}: ${(students || []).map((s) => s.full_name).join(', ')}`, html })
      if (r.success) sent += 1; else failed.push(teacher.email)
    }

    return json({ sent, failed })
  } catch (e) {
    console.error(e)
    return json({ error: 'Could not send' }, 500)
  }
})
