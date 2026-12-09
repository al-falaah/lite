// New Zealand national public holidays, worked out in code (no outside
// calendar). Regional anniversary days are left out.

// Matariki is set by law for each year (Te Kāhui o Matariki Public Holiday Act 2022).
const MATARIKI = {
  2022: [6, 24], 2023: [7, 14], 2024: [6, 28], 2025: [6, 20], 2026: [7, 10],
  2027: [6, 25], 2028: [7, 14], 2029: [7, 6], 2030: [6, 21],
};

const key = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const day = (y, m, d) => new Date(y, m - 1, d);
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// nth Monday of a month (n = 1..4)
function nthMonday(y, m, n) {
  const first = day(y, m, 1);
  const offset = (8 - first.getDay()) % 7; // days to the first Monday
  return day(y, m, 1 + offset + (n - 1) * 7);
}

// Easter Sunday (Anonymous Gregorian algorithm)
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return day(y, month, ((h + l - 7 * m + 114) % 31) + 1);
}

// A single holiday on a weekend moves to the Monday.
const monday = (d) => (d.getDay() === 6 ? addDays(d, 2) : d.getDay() === 0 ? addDays(d, 1) : d);

// A pair of days (25/26 Dec, 1/2 Jan): a weekend day moves to the next free weekday.
function pair(first, second) {
  if (first.getDay() === 6) return [addDays(first, 2), addDays(second, 2)]; // Sat+Sun → Mon+Tue
  if (first.getDay() === 5) return [first, addDays(second, 2)]; // Fri+Sat → Fri+Mon
  if (first.getDay() === 0) return [addDays(first, 2), second]; // Sun+Mon → Tue+Mon
  return [first, second];
}

const cache = {};
function forYear(y) {
  if (cache[y]) return cache[y];
  const out = {};
  const put = (d, name) => { out[key(d)] = name; };
  const [ny, ny2] = pair(day(y, 1, 1), day(y, 1, 2));
  put(ny, "New Year's Day");
  put(ny2, "Day after New Year's Day");
  put(monday(day(y, 2, 6)), 'Waitangi Day');
  const e = easter(y);
  put(addDays(e, -2), 'Good Friday');
  put(addDays(e, 1), 'Easter Monday');
  put(monday(day(y, 4, 25)), 'Anzac Day');
  put(nthMonday(y, 6, 1), "King's Birthday");
  if (MATARIKI[y]) put(day(y, ...MATARIKI[y]), 'Matariki');
  put(nthMonday(y, 10, 4), 'Labour Day');
  const [xmas, boxing] = pair(day(y, 12, 25), day(y, 12, 26));
  put(xmas, 'Christmas Day');
  put(boxing, 'Boxing Day');
  cache[y] = out;
  return out;
}

/** The NZ public holiday on this calendar date, or null. */
export function nzHoliday(date) {
  return forYear(date.getFullYear())[key(date)] || null;
}
