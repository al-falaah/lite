import { useEffect, useState } from 'react';
import { fetchRange } from '../../services/recitationPassages';
import { toArabicDigits, toMushafFont } from '../../utils/quran';

/**
 * Shows a recitation passage in the mushaf font, each āyah followed by its
 * end-of-āyah number. For older rows without a Qur'an reference, shows the
 * free-text passage instead.
 */
export default function PassageView({ rec, size = 'text-2xl sm:text-3xl', className = '' }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const { sura, aya_from: from, aya_to: to } = rec || {};

  useEffect(() => {
    let live = true;
    setRows(null);
    setFailed(false);
    if (!sura || !from || !to) return undefined;
    fetchRange(sura, from, to)
      .then((r) => { if (live) setRows(r); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [sura, from, to]);

  if (!sura) {
    const arabic = /[؀-ۿ]/.test(rec?.passage || '');
    return arabic
      ? <p dir="rtl" lang="ar" className={`font-quran ${size} leading-[2.2] text-center ${className}`}>{rec?.passage}</p>
      : <p className={`text-base font-semibold ${className}`}>{rec?.passage}</p>;
  }

  if (failed) return <p className={`text-sm ${className}`}>Could not load the text. Read {rec.passage} from your mushaf.</p>;
  if (!rows) return <div className="h-24 animate-pulse rounded bg-black/5" />;

  return (
    <p dir="rtl" lang="ar" className={`font-quran ${size} text-center ${className}`} style={{ lineHeight: 2.3 }}>
      {rows.map((r) => (
        <span key={r.aya}>
          {toMushafFont(r.text)}
          <span className="mx-1 opacity-80">{toArabicDigits(r.aya)}</span>{' '}
        </span>
      ))}
    </p>
  );
}
