import Letter from '../letters/Letter';
import { KINDS, rowsOf } from './score';

// The text of a reading test. The student sees it plain; the teacher can tap each word (onTap).

const SIZE = { each: 'text-4xl leading-[1.9]', phrase: 'text-3xl leading-[2]', verse: 'text-[1.7rem] leading-[2.1] sm:text-3xl sm:leading-[2.1]' };
const label = (ids) => KINDS.filter((k) => ids.includes(k.id)).map((k) => k.label).join(', ');

function Word({ text, id, marks, onTap, selected, each }) {
  if (!onTap) return <bdi><Letter>{text}</Letter></bdi>;
  const kinds = marks[id] || [];
  const tone = kinds.length ? 'bg-red-50 text-red-800 ring-1 ring-red-300' : selected ? 'bg-wine-50 ring-1 ring-wine-400' : 'hover:bg-gray-100';
  return (
    <button type="button" onClick={() => onTap(id, each)} aria-pressed={kinds.length > 0}
      className={`inline-flex min-h-[44px] min-w-[44px] flex-col items-center justify-center rounded-md px-1.5 align-top ${tone}`}>
      <bdi><Letter>{text}</Letter></bdi>
      {kinds.length > 0 && <span dir="ltr" className="-mt-2 pb-1 font-sans text-[11px] font-medium leading-tight">{each ? 'Mistake' : label(kinds)}</span>}
    </button>
  );
}

export default function TestText({ section, surah, marks = {}, onTap, selected }) {
  const rows = rowsOf(section, surah);
  const each = section.kind === 'each';
  const word = (w, r, i) => <Word key={i} text={w} id={`${section.id}.${r}.${i}`} marks={marks} onTap={onTap} selected={selected === `${section.id}.${r}.${i}`} each={each} />;
  if (each) {
    return (
      <div className="divide-y divide-gray-100">
        {rows.map((row, r) => (
          <div key={r} className="py-2">
            {section.labels && <p className="text-xs text-gray-500">{section.labels[r]}</p>}
            <div dir="rtl" lang="ar" className={`grid gap-1 !text-center font-quran text-gray-900 ${SIZE.each} ${row.length === 7 ? 'grid-cols-4 sm:grid-cols-7' : row.length === 6 ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-3'}`}>
              {row.map((w, i) => <span key={i} className="flex justify-center">{word(w, r, i)}</span>)}
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <ol className="divide-y divide-gray-100">
      {rows.map((row, r) => (
        <li key={r} dir="rtl" lang="ar" className="flex items-start gap-3 py-2 font-quran text-gray-900">
          <span className="w-6 flex-none pt-4 !text-center font-sans text-xs text-gray-500">{r + 1}</span>
          <span className={`flex min-w-0 flex-1 flex-wrap ${onTap ? 'gap-x-1' : 'gap-x-2.5'} ${section.kind === 'phrase' ? SIZE.phrase : SIZE.verse}`}>{row.map((w, i) => word(w, r, i))}</span>
          {section.refs && onTap && <span dir="ltr" className="flex-none pt-4 font-sans text-xs text-gray-400">{section.refs[r]}</span>}
        </li>
      ))}
    </ol>
  );
}
