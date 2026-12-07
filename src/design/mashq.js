/**
 * Student portal design tokens.
 *
 * A plain application style: Inter, neutral greys, white cards with a 1px
 * border, wine for the primary action and the active menu item only, and
 * green / amber / red for status. Colours are CSS variables on `.mashq`
 * (index.css) so the portal can be re-themed in one place.
 *
 * The file and the `mq` names are kept from the earlier design so existing
 * components keep working; the values are what changed.
 */

// ── Ground & text ──────────────────────────────────────────────
export const MASHQ_ROOT = 'mashq'; // class on the portal root; scopes CSS vars

export const PAPER = 'bg-[var(--mq-paper)]';
export const PAPER_RAISED = 'bg-[var(--mq-paper-raised)]';
export const INK = 'text-[var(--mq-ink)]';
export const INK_SOFT = 'text-[var(--mq-ink-soft)]';
export const INK_FAINT = 'text-[var(--mq-ink-faint)]';

export const ACCENT = 'var(--mq-accent)';
export const ACCENT_TEXT = 'text-[var(--mq-accent)]';
export const ACCENT_BG = 'bg-[var(--mq-accent)]';

export const RULE = 'border-[var(--mq-rule)]';
export const RULE_STRONG = 'border-[var(--mq-rule-strong)]';

// ── Type ───────────────────────────────────────────────────────
export const FONT_ARABIC = "font-['Amiri',serif]";
// Monospace only for codes people copy (referral code, IDs).
export const FONT_MONO = 'font-mono';

// Small caption above a value or a group.
export const SPEC_LABEL = 'text-xs font-medium text-[var(--mq-ink-faint)]';
export const SPEC_READOUT = 'tabular-nums text-[var(--mq-ink)]';

export const DISPLAY = 'font-sans font-semibold tracking-tight text-[var(--mq-ink)]';
export const HEADING = 'font-sans font-semibold text-[var(--mq-ink)]';
export const BODY = 'font-sans text-[var(--mq-ink-soft)]';

// ── Cards ──────────────────────────────────────────────────────
export const SHEET = 'bg-[var(--mq-paper-raised)] border border-[var(--mq-rule)] rounded-lg mashq-sheet';
export const SHEET_PAD = 'p-5';
export const SHEET_HEADER = 'px-5 py-4 border-b border-[var(--mq-rule)]';

// ── Buttons ────────────────────────────────────────────────────
export const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md ' +
  'bg-[var(--mq-accent)] text-[var(--mq-on-accent)] text-sm font-medium ' +
  'hover:bg-[var(--mq-accent-deep)] active:bg-[var(--mq-accent-deeper)] ' +
  'disabled:bg-[var(--mq-rule)] disabled:text-[var(--mq-ink-faint)] disabled:cursor-not-allowed ' +
  'transition-colors mashq-focus';

export const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md ' +
  'bg-white border border-[var(--mq-rule-strong)] text-[var(--mq-ink)] text-sm font-medium ' +
  'hover:bg-[var(--mq-paper-tint)] ' +
  'disabled:opacity-50 disabled:cursor-not-allowed transition-colors mashq-focus';

export const BTN_GHOST =
  'inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded-md ' +
  'text-[var(--mq-ink-soft)] text-sm font-medium ' +
  'hover:bg-[var(--mq-paper-tint)] hover:text-[var(--mq-ink)] transition-colors mashq-focus';

// ── Navigation ─────────────────────────────────────────────────
const NAV_BASE = 'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors mashq-focus';
export const NAV_ITEM = `${NAV_BASE} text-[var(--mq-ink-soft)] hover:bg-[var(--mq-paper-tint)] hover:text-[var(--mq-ink)]`;
export const NAV_ITEM_ACTIVE = `${NAV_BASE} bg-[var(--mq-paper-tint)] font-medium text-[var(--mq-ink)]`;

// Mobile bottom bar item.
export const BOTTOM_ITEM =
  'flex flex-col items-center justify-center gap-1 flex-1 min-h-[56px] py-2 text-[11px] font-medium transition-colors mashq-focus';
export const BOTTOM_ITEM_ACTIVE = `${BOTTOM_ITEM} text-[var(--mq-accent)]`;
export const BOTTOM_ITEM_INACTIVE = `${BOTTOM_ITEM} text-[var(--mq-ink-faint)] hover:text-[var(--mq-ink)]`;

// ── Inputs ─────────────────────────────────────────────────────
export const INPUT =
  'w-full text-sm text-[var(--mq-ink)] placeholder-[var(--mq-ink-ghost)] ' +
  'border border-[var(--mq-rule-strong)] rounded-md px-3 py-2 bg-white ' +
  'focus:border-[var(--mq-accent)] focus:outline-none focus:ring-2 focus:ring-wine-700/15 ' +
  'disabled:opacity-50 disabled:cursor-not-allowed';
export const TEXTAREA = `${INPUT} resize-y`;
export const LABEL = 'block mb-1.5 text-sm font-medium text-[var(--mq-ink)]';

// ── Modal ──────────────────────────────────────────────────────
export const MODAL_SCRIM = 'fixed inset-0 bg-gray-900/50 flex items-end sm:items-center justify-center z-50 sm:p-4';
export const MODAL_PANEL =
  'bg-white rounded-t-xl sm:rounded-xl border border-[var(--mq-rule)] shadow-xl ' +
  'w-full sm:max-w-lg max-h-[95vh] sm:max-h-[90vh] overflow-y-auto';
export const MODAL_HEADER =
  'sticky top-0 bg-white border-b border-[var(--mq-rule)] px-5 py-4 flex items-baseline justify-between gap-3 z-10';
export const MODAL_FOOTER =
  'sticky bottom-0 px-5 py-3 border-t border-[var(--mq-rule)] bg-[var(--mq-paper)] flex justify-end gap-2';

// ── Layout ─────────────────────────────────────────────────────
export const CONTAINER = 'max-w-5xl mx-auto px-4 sm:px-6 lg:px-8';
