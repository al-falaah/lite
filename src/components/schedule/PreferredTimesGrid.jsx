import { Check } from 'lucide-react';
import { BANDS, DAY_KEYS, DAY_SHORT, slotsLabel } from '../../services/availability';

// Days x times of day; tap every box that suits. value: ['sat:morning', ...]
// in the person's own time zone.
export default function PreferredTimesGrid({ value = [], onChange, timezone }) {
  const on = new Set(value);
  const toggle = (k) => onChange(on.has(k) ? value.filter((x) => x !== k) : [...value, k]);
  const toggleRow = (b) => {
    const keys = DAY_KEYS.map((d) => `${d}:${b}`);
    const all = keys.every((k) => on.has(k));
    onChange(all ? value.filter((x) => !keys.includes(x)) : [...new Set([...value, ...keys])]);
  };
  return (
    <div>
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <div className="grid grid-cols-[minmax(76px,auto)_repeat(7,minmax(0,1fr))] gap-1 p-2 sm:gap-2 sm:p-3">
          <div />
          {DAY_SHORT.map((d) => <div key={d} className="pb-1 text-center text-xs font-medium text-gray-500">{d}</div>)}
          {BANDS.map((b) => (
            <div key={b.id} className="contents">
              <button type="button" onClick={() => toggleRow(b.id)} className="pr-1 text-left" title={`Every ${b.label.toLowerCase()}`}>
                <span className="block text-sm font-medium text-gray-900">{b.label}</span>
                <span className="block text-[11px] text-gray-500">{b.range}</span>
              </button>
              {DAY_KEYS.map((d, i) => {
                const k = `${d}:${b.id}`;
                const sel = on.has(k);
                return (
                  <button key={k} type="button" onClick={() => toggle(k)} aria-pressed={sel}
                    aria-label={`${DAY_SHORT[i]} ${b.label.toLowerCase()}`}
                    className={`flex h-10 items-center justify-center rounded-md border transition-colors ${sel ? 'border-wine-700 bg-wine-700 text-white' : 'border-gray-200 bg-white hover:border-wine-300 hover:bg-wine-50'}`}>
                    {sel && <Check className="h-4 w-4" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="mt-2 text-xs text-gray-500">
        {value.length ? <>Selected: {slotsLabel(value, { max: 10 })} · <button type="button" className="text-wine-700 hover:underline" onClick={() => onChange([])}>Clear</button></> : 'Nothing selected yet.'}
      </p>
      {timezone && <p className="mt-1 text-xs text-gray-500">Times are in your time zone ({timezone.replace(/_/g, ' ')}).</p>}
    </div>
  );
}
