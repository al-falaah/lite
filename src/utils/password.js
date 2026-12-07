// One password rule for every account (students, teachers, staff).
// Shown as a checklist wherever a password is set, and used to explain
// Supabase's own "weak password" error in the same words.

export const PASSWORD_RULES = [
  { id: 'length', label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { id: 'case', label: 'An upper-case and a lower-case letter', test: (p) => /[a-z]/.test(p) && /[A-Z]/.test(p) },
  { id: 'number', label: 'A number', test: (p) => /\d/.test(p) },
];

export const PASSWORD_HINT = 'At least 8 characters, with upper- and lower-case letters and a number.';

export const passwordOk = (p) => PASSWORD_RULES.every((r) => r.test(p || ''));

// Supabase error → message in the same words as the checklist.
export function passwordError(error) {
  const m = String(error?.message || '');
  if (error?.code === 'weak_password' || (/password/i.test(m) && /(at least|should|weak|characters)/i.test(m))) return `Password too weak. ${PASSWORD_HINT}`;
  if (/same.*(old|previous)|different from the old/i.test(m)) return 'Choose a password different from your current one.';
  return m || 'Could not save the password';
}
