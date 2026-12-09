import { Children, isValidElement, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

// Controls that replace the browser's native <select>.
//
// Segmented: a few fixed options shown side by side (e.g. QARI | TMP | EASI).
// SelectMenu: a button that opens a styled list, for longer or growing lists.
// Long lists get a filter box; options may carry a `group` heading.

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

// Lists longer than this get a filter box at the top.
const SEARCH_AT = 12;
// "Yā-Sīn" and "yasin" match: lower case, no accents, no spaces or punctuation.
const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s'’ʿʾ.\-()]/g, '').toLowerCase();
const SIZES = {
  sm: 'rounded-md px-2.5 py-1.5 text-xs',
  md: 'rounded-md px-3 py-2 text-sm',
  lg: 'rounded-lg px-3 py-2.5 text-base shadow-sm sm:text-sm', // public pages
};

export function SelectMenu({ value, onChange, options, placeholder = 'Choose', className = '', ariaLabel, align = 'left', size = 'md', disabled = false, id, searchable }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  const list = useRef(null);
  const menu = useRef(null);
  const [pos, setPos] = useState(null);
  const current = options.find((o) => o.value === value);
  const canSearch = searchable ?? options.length > SEARCH_AT;
  const t = fold(q);
  const shown = t ? options.filter((o) => fold(`${o.label} ${o.group || ''} ${o.hint || ''}`).includes(t)) : options;

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (ref.current?.contains(e.target) || menu.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // The list is drawn on top of the page (not inside the trigger's box), so
  // windows and scrolling panels cannot cut it off. It opens upwards when
  // there is more room above, and follows the trigger on scroll.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 8;
      const above = r.top - 8;
      const up = below < 260 && above > below;
      setPos({
        left: align === 'right' ? undefined : Math.max(8, r.left),
        right: align === 'right' ? Math.max(8, window.innerWidth - r.right) : undefined,
        top: up ? undefined : r.bottom + 4,
        bottom: up ? window.innerHeight - r.top + 4 : undefined,
        minWidth: r.width,
        maxHeight: Math.max(140, Math.min(320, (up ? above : below) - (canSearch ? 48 : 4))),
      });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [open, align, canSearch]);

  // Keep the highlighted row in view (long lists, keyboard use).
  useEffect(() => {
    if (!open || hi < 0) return;
    list.current?.querySelector(`[data-i="${hi}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, hi]);

  const show = () => { setQ(''); setOpen(true); setHi(Math.max(0, options.indexOf(current))); };
  const choose = (o) => { if (!o || o.disabled) return; onChange(o.value); setOpen(false); };

  const onKey = (e) => {
    if (e.key === 'Escape') { setOpen(false); return; }
    if (e.key === 'Tab') { setOpen(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { show(); return; }
      if (!shown.length) return;
      const d = e.key === 'ArrowDown' ? 1 : -1;
      setHi((h) => (h + d + shown.length) % shown.length);
      return;
    }
    if (e.key === 'Enter' && open) { e.preventDefault(); choose(shown[hi]); return; }
    if (e.key === ' ' && open && !canSearch) { e.preventDefault(); choose(shown[hi]); }
  };

  let lastGroup;
  return (
    <div ref={ref} className={`relative ${className}`} onKeyDown={onKey}>
      <button
        type="button"
        id={id}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => (open ? setOpen(false) : show())}
        className={`flex w-full items-center justify-between gap-2 border border-gray-300 bg-white text-left hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-wine-600/40 disabled:cursor-not-allowed disabled:opacity-50 ${SIZES[size] || SIZES.md}`}
      >
        <span className={current ? 'truncate text-gray-900' : 'truncate text-gray-400'}>{current?.label || placeholder}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && pos && createPortal(
        <div ref={menu}
          style={{ position: 'fixed', left: pos.left, right: pos.right, top: pos.top, bottom: pos.bottom, minWidth: pos.minWidth }}
          className="z-[70] max-w-[calc(100vw-1rem)] overflow-hidden rounded-md border border-gray-200 bg-white text-sm shadow-lg">
          {canSearch && (
            <div className="border-b border-gray-100 p-1.5">
              <input
                autoFocus
                value={q}
                onChange={(e) => { setQ(e.target.value); setHi(0); }}
                placeholder="Type to filter"
                aria-label="Filter options"
                className="w-full rounded border border-gray-200 px-2.5 py-1.5 text-base focus:border-wine-600 focus:outline-none sm:text-sm"
              />
            </div>
          )}
          <ul ref={list} role="listbox" className="overflow-auto py-1" style={{ maxHeight: pos.maxHeight }}>
            {!shown.length && <li className="px-3 py-2 text-gray-400">No match</li>}
            {shown.map((o, i) => {
              const on = o.value === value;
              const head = o.group && o.group !== lastGroup;
              lastGroup = o.group;
              return [
                head && <li key={`g:${o.group}:${i}`} role="presentation" className="px-3 pb-1 pt-2.5 text-xs font-medium text-gray-400">{o.group}</li>,
                <li
                  key={o.value}
                  data-i={i}
                  role="option"
                  aria-selected={on}
                  onMouseEnter={() => setHi(i)}
                  onMouseDown={(e) => { e.preventDefault(); choose(o); }}
                  className={`flex items-center justify-between gap-3 px-3 py-2 sm:whitespace-nowrap ${o.disabled ? 'cursor-default text-gray-300' : 'cursor-pointer'} ${i === hi && !o.disabled ? 'bg-gray-100' : ''} ${on ? 'font-medium text-gray-900' : o.disabled ? '' : 'text-gray-700'}`}
                >
                  <span>
                    {o.label}
                    {o.hint && <span className="ml-2 text-xs text-gray-400">{o.hint}</span>}
                  </span>
                  {on && <Check className="h-4 w-4 shrink-0 text-wine-700" />}
                </li>,
              ];
            })}
          </ul>
        </div>,
        document.body,
      )}
    </div>
  );
}

// Text of an <option>'s children, e.g. {name} (ID: {id}) -> "Ana (ID: 4)".
const textOf = (node) => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement(node)) return textOf(node.props.children);
  return '';
};

function collectOptions(children, out = [], group) {
  Children.toArray(children).forEach((c) => {
    if (!isValidElement(c)) return;
    if (c.type === 'option') {
      const label = textOf(c.props.children);
      out.push({ value: String(c.props.value ?? label), label, disabled: !!c.props.disabled, ...(group ? { group } : {}) });
    } else {
      collectOptions(c.props.children, out, c.type === 'optgroup' ? c.props.label : group);
    }
  });
  return out;
}

const LAYOUT = /^((sm|md|lg|xl):)?(w-|min-w-|max-w-|flex-|grow|shrink|basis-|mt-|mb-|ml-|mr-|mx-|my-)/;

/**
 * Drop-in for a native <select>: same <option> children and onChange(e) with
 * e.target.value, shown as SelectMenu. Width and margin classes carry over;
 * "text-xs" picks the small size. An empty-value option stays selectable and is the placeholder text.
 */
export function Select({ value, onChange, children, className = '', disabled, id, name, required, searchable, size, 'aria-label': ariaLabel }) {
  const all = collectOptions(children);
  const blank = all.find((o) => o.value === '');
  const layout = className.split(/\s+/).filter((t) => LAYOUT.test(t)).join(' ');
  const v = value == null ? '' : String(value);
  const menu = (
    <SelectMenu
      id={id}
      value={v}
      onChange={(next) => onChange?.({ target: { value: next, name } })}
      options={all}
      placeholder={blank?.label || 'Choose'}
      className={required ? 'w-full' : layout || 'w-full'}
      size={size || (/(^|\s)text-xs(\s|$)/.test(className) ? 'sm' : 'md')}
      disabled={disabled}
      ariaLabel={ariaLabel}
      searchable={searchable}
    />
  );
  if (!required) return menu;
  // Hidden field so the browser still blocks submitting with nothing chosen.
  return (
    <div className={`relative ${layout || 'w-full'}`}>
      {menu}
      <input
        tabIndex={-1}
        aria-hidden="true"
        required
        value={v}
        onChange={() => {}}
        className="pointer-events-none absolute bottom-0 left-1/2 h-px w-px opacity-0"
      />
    </div>
  );
}
