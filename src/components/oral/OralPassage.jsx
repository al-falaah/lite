import { toArabicDigits, toMushafFont } from '../../utils/quran';

/**
 * Āyāt in the mushaf font, each followed by its number. `mark` highlights
 * words {aya, from, to} (positions in the āyah split on spaces, as in the
 * question bank). `only` shows just that āyah.
 */
export default function OralPassage({ ayat, mark, only, size = 'text-2xl sm:text-3xl', className = '' }) {
  const rows = (ayat || []).filter((a) => !only || a.aya === only);
  return (
    <p dir="rtl" lang="ar" className={`font-quran ${size} text-center ${className}`} style={{ lineHeight: 2.3 }}>
      {rows.map((a) => {
        const words = String(a.text || '').trim().split(/\s+/);
        return (
          <span key={a.aya}>
            {words.map((w, i) => {
              const on = mark && mark.aya === a.aya && i >= mark.from && i <= mark.to;
              return (
                <span key={i}>
                  <span className={on ? 'rounded bg-amber-200/80 px-0.5 text-wine-900' : ''}>{toMushafFont(w)}</span>{' '}
                </span>
              );
            })}
            <span className="mx-1 opacity-80">{toArabicDigits(a.aya)}</span>{' '}
          </span>
        );
      })}
    </p>
  );
}
