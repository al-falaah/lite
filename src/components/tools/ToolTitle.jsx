import { TOOLS } from './toolRegistry';

export function BetaBadge({ className = '' }) {
  return (
    <span className={`inline-block rounded border border-gray-300 text-gray-600 text-[10px] font-medium uppercase tracking-wider px-1.5 py-px ${className}`}>
      Beta
    </span>
  );
}

export function ToolIcon({ tool, size = 'md' }) {
  const Icon = tool.icon;
  const box = size === 'lg' ? 'h-12 w-12 rounded-xl' : 'h-10 w-10 rounded-lg';
  const glyph = size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';
  return (
    <span className={`${box} shrink-0 inline-flex items-center justify-center border border-gray-200 bg-white text-wine-700`}>
      <Icon className={glyph} strokeWidth={1.75} />
    </span>
  );
}

// Title block at the top of each tool page: icon, English name, Arabic name on its
// own line, and what the tool is. `after` is anything that follows (stats, forms).
export default function ToolTitle({ path, after }) {
  const t = TOOLS.find((x) => x.path === path);
  if (!t) return null;
  return (
    <div>
      <div className="flex items-center gap-3.5">
        <ToolIcon tool={t} size="lg" />
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold text-gray-900 tracking-tight leading-tight">
            {t.name}
            {t.beta && <BetaBadge className="ml-2 align-middle" />}
          </h1>
          <p className="text-sm text-gray-500 leading-snug">
            {t.ar && <bdi dir="rtl" lang="ar" className="font-arabic text-base text-gray-700">{t.ar}</bdi>}
            {t.ar && <span className="mx-1.5 text-gray-300">·</span>}
            {t.kind}
          </p>
        </div>
      </div>
      {after}
    </div>
  );
}
