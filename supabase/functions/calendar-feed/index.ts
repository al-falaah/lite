// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Calendar subscription feed (ICS). GET ?t=<token> from public.calendar_feeds.
// Calendar apps (Google, Apple, Outlook) fetch it without signing in, so the
// token is the only key: anyone with the link can read the classes in it.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const PROGRAM = { essentials: 'EASI', tajweed: 'TMP', qari: 'QARI' }
const TYPE = { main: 'main class', short: 'short class', makeup: 'makeup class' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const esc = (s: string) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

// Lines longer than 75 octets continue on the next line after a space.
function fold(line: string) {
  const bytes = new TextEncoder().encode(line)
  if (bytes.length <= 75) return line
  const out: string[] = []
  let cur = ''
  let size = 0
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length
    if (size + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; size = 0 }
    cur += ch
    size += n
  }
  out.push(cur)
  return out.join('\r\n ')
}

serve(async (req) => {
  const token = new URL(req.url).searchParams.get('t') || ''
  if (!UUID.test(token)) return new Response('Not found', { status: 404 })

  const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
  const { data: feed } = await supabase.from('calendar_feeds').select('token').eq('token', token).maybeSingle()
  if (!feed) return new Response('Not found', { status: 404 })

  const { data, error } = await supabase.rpc('calendar_feed', { p_token: token })
  if (error) {
    console.error(error)
    return new Response('Could not load classes', { status: 500 })
  }
  const rows = data || []
  const oneStudent = new Set(rows.map((r) => r.student_id)).size <= 1
  const now = stamp(new Date())

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//The FastTrack Madrasah//Classes//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:FastTrack Madrasah classes',
    'X-PUBLISHED-TTL:PT6H',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
  ]
  for (const r of rows) {
    if (!r.starts_at) continue
    const start = new Date(r.starts_at)
    const end = new Date(start.getTime() + (r.minutes || 60) * 60000)
    const what = `${PROGRAM[r.program] || r.program} ${TYPE[r.class_type] || 'class'}`
    const who = oneStudent ? (r.teacher_name ? ` with ${r.teacher_name}` : '') : ` · ${r.student_name}`
    const notes = [
      `Week ${r.week}`,
      r.teacher_name && !oneStudent ? `Teacher: ${r.teacher_name}` : null,
      r.meeting_link ? `Join: ${r.meeting_link}` : null,
    ].filter(Boolean).join('\n')
    lines.push(
      'BEGIN:VEVENT',
      `UID:${r.id}@fasttrackmadrasah`,
      `DTSTAMP:${now}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      fold(`SUMMARY:${esc(what + who)}`),
      fold(`DESCRIPTION:${esc(notes)}`),
      ...(r.meeting_link ? [fold(`LOCATION:${esc(r.meeting_link)}`), fold(`URL:${r.meeting_link}`)] : []),
      `STATUS:${r.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`,
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')

  return new Response(lines.join('\r\n') + '\r\n', {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="classes.ics"',
      'Cache-Control': 'private, max-age=900',
    },
  })
})
