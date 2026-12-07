import { SelectMenu } from '../common/Picker';
import { SURAH_NAMES, AYAH_COUNTS } from '../../utils/quran';

const OPTIONS = Array.from({ length: 114 }, (_, i) => i + 1)
  .map((n) => ({ value: n, label: `${n}. ${SURAH_NAMES[n]} (${AYAH_COUNTS[n]})` }));

/** Picker of the 114 sūrahs, with a filter box. Props: value (number), onChange(n), label, className. */
export default function SurahSelect({ value, onChange, label = 'Sūrah', className = '' }) {
  return (
    <SelectMenu
      value={Number(value)}
      onChange={(n) => onChange(Number(n))}
      options={OPTIONS}
      ariaLabel={label}
      size="lg"
      className={className}
    />
  );
}
