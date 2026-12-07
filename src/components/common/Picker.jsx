import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

// Controls that replace the browser's native <select>.
//
// Segmented: a few fixed options shown side by side (e.g. QARI | TMP | EASI).
// SelectMenu: a button that opens a styled list, for longer or growing lists.

export function Segmented({ value, onChange, options, size = 'md', className = '', ariaLabel }) {
  const pad = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm';
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={`inline-flex rounded-md border border-gray-300 bg-white p-0.5 ${className}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`${pad} rounded font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-wine-600/40 ${
              on ? 'bg-wine-700 text-white' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function SelectMenu({ value, onChange, options, placeholder = 'Choose', className = '', ariaLabel, align = 'left' }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const ref = useRef(null);
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const choose = (o) => { onChange(o.value); setOpen(false); };

  const onKey = (e) => {
    if (e.key === 'Escape') { setOpen(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setOpen(true); setHi(Math.max(0, options.indexOf(current))); return; }
      const d = e.key === 'ArrowDown' ? 1 : -1;
      setHi((h) => (h + d + options.length) % options.length);
    }
    if ((e.key === 'Enter' || e.key === ' ') && open && hi >= 0) { e.preventDefault(); choose(options[hi]); }
  };

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => { setOpen((o) => !o); setHi(Math.max(0, options.indexOf(current))); }}
        onKeyDown={onKey}
        className="flex w-full items-center justify-between gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-left text-sm hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-wine-600/40"
      >
        <span className={current ? 'truncate text-gray-900' : 'truncate text-gray-400'}>{current?.label || placeholder}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul
          role="listbox"
          className={`absolute z-50 mt-1 max-h-64 min-w-full overflow-auto rounded-md border border-gray-200 bg-white py-1 text-sm shadow-lg ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {options.map((o, i) => {
            const on = o.value === value;
            return (
              <li
                key={o.value}
                role="option"
                aria-selected={on}
                onMouseEnter={() => setHi(i)}
                onMouseDown={(e) => { e.preventDefault(); choose(o); }}
                className={`flex cursor-pointer items-center justify-between gap-3 whitespace-nowrap px-3 py-2 ${i === hi ? 'bg-gray-100' : ''} ${on ? 'font-medium text-gray-900' : 'text-gray-700'}`}
              >
                <span>
                  {o.label}
                  {o.hint && <span className="ml-2 text-xs text-gray-400">{o.hint}</span>}
                </span>
                {on && <Check className="h-4 w-4 text-wine-700" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
