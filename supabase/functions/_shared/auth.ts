// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Who is calling an edge function.
//
//   const auth = await authorize(req, { staff: true, service: true })
//   if (!auth.ok) return deny(auth, corsHeaders)
//
// service: the caller holds the service role key (another function, a job)
// staff:   a signed-in user whose profile has is_admin
// roles:   a signed-in user whose profile role is one of these
// user:    any signed-in user

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

export type Caller =
  | { kind: 'service' }
  | { kind: 'user'; id: string; email: string; role: string | null; isAdmin: boolean }

type Rule = { service?: boolean; staff?: boolean; roles?: string[]; user?: boolean }
type Result = { ok: true; caller: Caller } | { ok: false; status: number; error: string }

export function bearer(req: Request): string {
  const h = req.headers.get('Authorization') || req.headers.get('authorization') || ''
  return h.startsWith('Bearer ') ? h.slice(7).trim() : ''
}

export function adminClient() {
  return createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export async function authorize(req: Request, rule: Rule): Promise<Result> {
  const token = bearer(req)
  if (!token) return { ok: false, status: 401, error: 'Sign in required' }

  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (serviceKey && token === serviceKey) {
    return rule.service ? { ok: true, caller: { kind: 'service' } } : { ok: false, status: 403, error: 'Not allowed' }
  }

  const admin = adminClient()
  const { data: { user }, error } = await admin.auth.getUser(token)
  if (error || !user) return { ok: false, status: 401, error: 'Sign in required' }

  const { data: profile } = await admin.from('profiles').select('role, is_admin, suspended_at').eq('id', user.id).maybeSingle()
  if (profile?.suspended_at) return { ok: false, status: 403, error: 'This account is suspended' }

  const caller: Caller = {
    kind: 'user', id: user.id, email: user.email ?? '',
    role: profile?.role ?? null, isAdmin: profile?.is_admin === true,
  }
  if (rule.user) return { ok: true, caller }
  if (rule.staff && caller.isAdmin) return { ok: true, caller }
  if (rule.roles && caller.role && rule.roles.includes(caller.role)) return { ok: true, caller }
  return { ok: false, status: 403, error: 'Not allowed' }
}

export function deny(r: { status: number; error: string }, cors: Record<string, string>): Response {
  return new Response(JSON.stringify({ error: r.error }), {
    status: r.status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}
