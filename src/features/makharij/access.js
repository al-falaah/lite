import { supabase } from '../../services/supabase';

// Is this login an active teacher? Same lookup as the teacher portal: by login, then by email.
export async function isActiveTeacher(user) {
  let { data: teacher } = await supabase.from('teachers').select('is_active').eq('auth_user_id', user.id).maybeSingle();
  if (!teacher) ({ data: teacher } = await supabase.from('teachers').select('is_active').eq('email', user.email).maybeSingle());
  return !!teacher?.is_active;
}

// Is this login a director? Same test as RoleRoute: an admin profile with the director role.
export async function isDirector(user) {
  const { data: profile } = await supabase.from('profiles').select('is_admin, role').eq('id', user.id).maybeSingle();
  return !!(profile?.is_admin && profile.role === 'director');
}
