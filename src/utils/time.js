// Clock times as 24-hour "HH:MM" strings.

const pad = (n) => String(n).padStart(2, '0');
export const toMinutes = (v) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(v || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const fromMinutes = (n) => `${pad(Math.floor(n / 60) % 24)}:${pad(n % 60)}`;
export function timeLabel(v) {
  const n = toMinutes(v);
  if (n == null) return '';
  const h = Math.floor(n / 60);
  const m = n % 60;
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`;
}

// "930" → 09:30, "2pm" → 14:00, "14:30", "9.30 am", "1230pm"
export function parseTime(text) {
  const t = String(text || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  const ap = /(a|am|p|pm)$/.exec(t)?.[1];
  const body = ap ? t.slice(0, -ap.length) : t;
  let h; let m = 0;
  const sep = /^(\d{1,2})[:.](\d{1,2})$/.exec(body);
  if (sep) { h = Number(sep[1]); m = Number(sep[2]); }
  else if (/^\d{1,2}$/.test(body)) h = Number(body);
  else if (/^\d{3,4}$/.test(body)) { h = Number(body.slice(0, -2)); m = Number(body.slice(-2)); }
  else return null;
  if (ap) {
    if (h < 1 || h > 12) return null;
    if (ap.startsWith('p') && h < 12) h += 12;
    if (ap.startsWith('a') && h === 12) h = 0;
  }
  if (h > 23 || m > 59) return null;
  return fromMinutes(h * 60 + m);
}
