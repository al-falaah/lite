// Class strings shared by the staff pages (registrar, academic dean, director).

export const INPUT = 'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-wine-600 focus:outline-none focus:ring-2 focus:ring-wine-600/20 disabled:bg-gray-50';
export const SEARCH = 'w-full max-w-xs rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-wine-600 focus:outline-none';
export const BTN = 'inline-flex items-center justify-center gap-1.5 rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50';
export const BTN_2 = 'inline-flex items-center justify-center gap-1.5 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
export const BTN_SM = 'inline-flex items-center justify-center gap-1 rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
export const BTN_DANGER = 'inline-flex items-center justify-center gap-1.5 rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50';
export const CARD = 'rounded-lg border border-gray-200 bg-white';
export const THEAD = 'border-b border-gray-200 bg-gray-50 text-left text-xs font-medium text-gray-500';
export const ROW = 'cursor-pointer hover:bg-gray-50';
export const ROW_ON = 'cursor-pointer bg-wine-50/60';
export const LABEL = 'mb-1 block text-xs font-medium text-gray-500';

export const TONES = {
  green: 'bg-green-50 text-green-800',
  amber: 'bg-amber-50 text-amber-800',
  red: 'bg-red-50 text-red-700',
  blue: 'bg-blue-50 text-blue-700',
  wine: 'bg-wine-50 text-wine-700',
  gray: 'bg-gray-100 text-gray-700',
};

export const ago = (s) => {
  if (!s) return '–';
  const d = new Date(s);
  const days = Math.floor((Date.now() - d) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' } : {}) });
};

export const dateLong = (s) => (s ? new Date(s).toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: 'numeric' }) : '–');

export const money = (n) => `$${Number(n || 0).toLocaleString('en-NZ', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
