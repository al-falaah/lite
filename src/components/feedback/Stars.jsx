import { Star } from 'lucide-react';

const LABELS = ['', 'Poor', 'Below average', 'Okay', 'Good', 'Excellent'];

/** Read-only stars, e.g. ★★★★☆. */
export function StarsShow({ value, size = 'h-3.5 w-3.5' }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`${size} ${n <= value ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}`} />
      ))}
    </span>
  );
}

/** Pick 1-5 stars. */
export function StarsPick({ value, onChange }) {
  return (
    <div className="flex items-center gap-3">
      <div role="radiogroup" aria-label="Rating" className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}: ${LABELS[n]}`}
            onClick={() => onChange(n)} className="rounded p-0.5 mashq-focus">
            <Star className={`h-8 w-8 transition-colors ${n <= (value || 0) ? 'fill-amber-400 text-amber-400' : 'text-gray-300 hover:text-amber-300'}`} />
          </button>
        ))}
      </div>
      {value ? <span className="text-sm text-[var(--mq-ink-soft)]">{LABELS[value]}</span> : null}
    </div>
  );
}
