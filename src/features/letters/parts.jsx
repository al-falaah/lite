import Letter from './Letter';
import { practiseLabel } from './signs';

const AR = /([\u0600-\u06FF]+(?:[ \u0640]+[\u0600-\u06FF]+)*)/;

/** English text with any Arabic in it set in the muṣḥaf font. */
export function Mixed({ children }) {
  return String(children).split(AR).map((t, i) => (i % 2 ? <bdi key={i} dir="rtl" lang="ar" className="font-quran text-[1.25em]"><Letter>{t}</Letter></bdi> : t));
}

/** Most-missed letters and signs, as "ص, ض, long “aa”". missed: {tag: times}. */
export function PractiseList({ missed, max = 5 }) {
  const list = Object.entries(missed || {}).sort((a, b) => b[1] - a[1]).map(([t]) => practiseLabel(t)).filter(Boolean).slice(0, max);
  if (!list.length) return null;
  return list.map((t, i) => <span key={t}>{i ? ', ' : ''}<Mixed>{t}</Mixed></span>);
}
