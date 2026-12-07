import { useEffect, useMemo, useState } from 'react';
import { SelectMenu } from '../common/Picker';
import { listTranslations } from '../../services/quranenc';

// English name for an ISO language code (e.g. "yo" → "Yoruba").
const langName = (() => {
  let dn = null;
  try { dn = new Intl.DisplayNames(['en'], { type: 'language' }); } catch { /* old browser */ }
  return (iso) => {
    try { return (dn && dn.of(iso)) || iso; } catch { return iso; }
  };
})();

/**
 * A picker of QuranEnc translations grouped by language, with a filter box.
 * Props: value (translation key), onChange(key, translation), only (optional
 * array of allowed keys), label (aria-label), className.
 */
export default function TranslationSelect({ value, onChange, only, label = 'Translation', className = '' }) {
  const [all, setAll] = useState([]);
  useEffect(() => { listTranslations().then(setAll).catch(() => setAll([])); }, []);

  const groups = useMemo(() => {
    const list = only ? all.filter((t) => only.includes(t.key)) : all;
    const by = {};
    for (const t of list) (by[t.language_iso_code] ||= []).push(t);
    return Object.entries(by)
      .map(([iso, ts]) => ({ iso, name: langName(iso), ts }))
      .sort((a, b) => (a.iso === 'en' ? -1 : b.iso === 'en' ? 1 : a.name.localeCompare(b.name)));
  }, [all, only]);

  const options = useMemo(() => groups.flatMap((g) => g.ts.map((t) => ({
    value: t.key, group: g.name, label: t.title.replace(/^.*?Translation\s*-\s*/i, ''),
  }))), [groups]);

  return (
    <SelectMenu
      value={value}
      onChange={(k) => onChange(k, all.find((t) => t.key === k))}
      options={options}
      placeholder={all.length ? 'Choose a translation' : 'Loading translations…'}
      ariaLabel={label}
      size="lg"
      searchable
      className={className}
    />
  );
}
