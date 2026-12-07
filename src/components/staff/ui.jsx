import { useEffect } from 'react';
import { X } from 'lucide-react';
import { CARD, TONES } from './styles';

// Building blocks for the staff pages: page header, table card, side panel,
// modal and status pill.

export function PageHead({ title, sub, children }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-gray-500">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Toolbar({ children }) {
  return <div className="mt-6 flex flex-wrap items-center gap-3">{children}</div>;
}

/** Card around a table, with loading and empty states. */
export function TableCard({ loading, empty, emptyText = 'Nothing here.', className = 'mt-4', children, footer }) {
  return (
    <div className={`${CARD} overflow-x-auto ${className}`}>
      {loading ? (
        <p className="px-5 py-8 text-sm text-gray-500">Loading…</p>
      ) : empty ? (
        <p className="px-5 py-8 text-center text-sm text-gray-500">{emptyText}</p>
      ) : children}
      {!loading && !empty && footer}
    </div>
  );
}

export function Pill({ tone = 'gray', children, className = '' }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone] || TONES.gray} ${className}`}>{children}</span>;
}

/** Right-hand side panel. Page content should add lg:pr-[440px] while open. */
export function SidePanel({ kicker, title, onClose, footer, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 lg:inset-y-0 lg:left-auto lg:right-0 lg:w-[440px]">
      <div className="absolute inset-0 bg-gray-900/40 lg:hidden" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[440px] flex-col border-l border-gray-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-6 py-5">
          <div className="min-w-0">
            {kicker && <p className="text-xs font-medium text-gray-500">{kicker}</p>}
            <h2 className="mt-0.5 truncate text-lg font-semibold">{title}</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="-mr-1.5 rounded p-1.5 text-gray-400 hover:text-gray-700"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-sm">{children}</div>
        {footer && <div className="flex flex-wrap gap-2 border-t border-gray-200 bg-gray-50 px-6 py-4">{footer}</div>}
      </aside>
    </div>
  );
}

export function Modal({ title, sub, onClose, footer, wide = false, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`flex max-h-[90vh] w-full flex-col rounded-lg bg-white shadow-xl ${wide === 'xl' ? 'max-w-6xl' : wide ? 'max-w-3xl' : 'max-w-lg'}`}>
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            {sub && <p className="mt-0.5 text-sm text-gray-500">{sub}</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="-mr-1.5 rounded p-1.5 text-gray-400 hover:text-gray-700"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-sm">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-gray-200 px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}

/** Label/value grid used inside panels. */
export function Facts({ rows }) {
  return (
    <dl className="grid grid-cols-3 gap-y-2.5">
      {rows.filter(([, v]) => v != null && v !== '').map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-gray-500">{k}</dt>
          <dd className="col-span-2 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Kpi({ label, value, sub, tone = 'text-gray-500' }) {
  return (
    <div className={`${CARD} p-4`}>
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {sub && <p className={`text-xs ${tone}`}>{sub}</p>}
    </div>
  );
}

export function Pager({ page, pages, total, shown, onPage }) {
  if (pages <= 1) return <div className="border-t border-gray-100 px-5 py-3 text-xs text-gray-500">{total} total</div>;
  return (
    <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3 text-xs text-gray-500">
      <span>Showing {shown} of {total}</span>
      <span className="flex items-center gap-3">
        <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="hover:text-gray-900 disabled:opacity-40">Previous</button>
        <span className="text-gray-900">{page} / {pages}</span>
        <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="hover:text-gray-900 disabled:opacity-40">Next</button>
      </span>
    </div>
  );
}
