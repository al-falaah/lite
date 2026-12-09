import { createPortal } from 'react-dom';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import useBackClose from '../../../hooks/useBackClose';

// A full-screen page on a phone: back arrow, title, optional action.
// Covers the top bar and the tab bar; the back gesture closes it.
export default function PhoneScreen({ title, onBack, action, children }) {
  useBackClose(true, onBack);
  return createPortal(
    <div className="mashq-vars fixed inset-0 z-50 flex flex-col bg-[var(--mq-paper)] font-sans text-[var(--mq-ink)]" role="dialog" aria-label={title}
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
      <header className="flex h-14 flex-none items-center gap-1 border-b border-[var(--mq-rule)] bg-white px-2">
        <button onClick={onBack} aria-label="Back" className="rounded-md p-2 text-[var(--mq-ink)] hover:bg-[var(--mq-paper-tint)] mashq-focus">
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h1>
        {action}
      </header>
      <div className="flex-1 overflow-y-auto" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.5rem)' }}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

// Section caption and ruled rows used by the phone screens.
export const Caption = ({ children }) => (
  <p className="px-4 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-wider text-[var(--mq-ink-faint)]">{children}</p>
);

export const Group = ({ children }) => (
  <div className="divide-y divide-[var(--mq-rule)] border-y border-[var(--mq-rule)] bg-white">{children}</div>
);

export function Row({ label, sub, value, onClick, href, danger, icon: Icon, external }) {
  const inner = (
    <>
      {Icon && <Icon className="h-5 w-5 flex-none text-[var(--mq-ink-faint)]" strokeWidth={1.8} />}
      <span className="min-w-0 flex-1">
        <span className={`block truncate ${danger ? 'font-medium text-[var(--mq-accent)]' : ''}`}>{label}</span>
        {sub && <span className="block truncate text-xs text-[var(--mq-ink-faint)]">{sub}</span>}
      </span>
      {value != null && <span className="flex-none text-sm text-[var(--mq-ink-faint)]">{value}</span>}
      {(onClick || href) && !danger && (external ? <ArrowUpRight className="h-4 w-4 flex-none text-gray-400" /> : <ChevronRight className="h-4 w-4 flex-none text-gray-300" />)}
    </>
  );
  const cls = 'flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] active:bg-[var(--mq-paper-tint)] mashq-focus';
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>{inner}</a>;
  if (onClick) return <button type="button" onClick={onClick} className={cls}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}
