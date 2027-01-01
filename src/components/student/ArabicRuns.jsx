import Letter from '../../features/letters/Letter';

const ARABIC = /([\u0621-\u06ff]+(?: [\u0621-\u06ff]+)*)/;

/** Plain text with its Arabic words set in the mushaf font. */
export default function ArabicRuns({ text }) {
  return String(text).split(ARABIC).map((part, i) => (
    i % 2 ? <bdi key={i} dir="rtl" className="font-quran text-xl leading-none"><Letter>{part}</Letter></bdi> : part
  ));
}
