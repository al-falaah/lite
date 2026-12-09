// The FastTrack Madrasah wordmark: icon plus two lines, "Madrasah" spaced to
// the width of "The FastTrack". Letter spacing is in em, so the alignment
// holds at every size. Use this everywhere the name appears as a logo.
const SIZES = {
  xs: { img: 'h-7 w-7', text: 'text-xs', gap: 'gap-2' },
  sm: { img: 'h-8 w-8', text: 'text-sm', gap: 'gap-2' },
  md: { img: 'h-10 w-10', text: 'text-base', gap: 'gap-2.5' },
  lg: { img: 'h-14 w-14', text: 'text-xl', gap: 'gap-3' },
};

export default function Brand({ size = 'sm', light = false, icon = true, className = '' }) {
  const s = SIZES[size] || SIZES.sm;
  const ink = light ? 'text-white' : 'text-gray-900';
  return (
    <span className={`inline-flex items-center ${s.gap} ${className}`}>
      {icon && <img src={light ? '/favicon-white.svg' : '/favicon-wine.svg'} alt="" className={s.img} />}
      <span className={`flex flex-col leading-none -space-y-1 text-left ${ink}`}>
        <span className={`${s.text} font-brand font-semibold`} style={{ letterSpacing: '0.0005em' }}>The FastTrack</span>
        <span className={`${s.text} font-brand font-semibold`} style={{ letterSpacing: '0.28em' }}>Madrasah</span>
      </span>
    </span>
  );
}
