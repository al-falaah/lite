import { useEffect } from 'react';
import { X } from 'lucide-react';
import * as M from '../../design/mashq';

// Ādāb guides for students and teachers, opened from an icon in each portal.
// Texts: Qur'an by sūrah and āyah; ḥadīth by the common numbering
// (al-Bukhārī per Fatḥ al-Bārī, Muslim per ʿAbd al-Bāqī).

const GUIDES = {
  student: {
    title: 'Ādāb al-Ṭālib',
    sub: 'Etiquette of the student',
    open: { ar: 'وَقُل رَّبِّ زِدْنِي عِلْمًا', en: 'And say: My Lord, increase me in knowledge.', ref: 'Ṭā Hā 20:114' },
    points: [
      { h: 'Intention', t: 'Learn for the sake of Allah. "Actions are only by intentions."', ref: 'al-Bukhārī 1 · Muslim 1907' },
      { h: 'Before class', t: 'Make wuḍūʾ if you can. Sit somewhere quiet with your muṣḥaf and notebook. Join on time.' },
      { h: 'In class', t: 'Greet with salām. Camera on; microphone off unless you are speaking. No other apps. Address your teacher as Ustādh or Ustādhah.' },
      { h: 'Ask', t: 'If you do not understand, ask. "Ask the people of knowledge if you do not know."', ref: 'an-Naḥl 16:43' },
      { h: 'Recite with care', ar: 'وَرَتِّلِ ٱلْقُرْءَانَ تَرْتِيلًا', t: '"And recite the Qur\'an with measured recitation."', ref: 'al-Muzzammil 73:4' },
      { h: 'After class', t: 'Revise, and finish the week\'s tasks before the next class. Thank your teacher. "Whoever does not thank people has not thanked Allah."', ref: 'at-Tirmidhī 1954' },
      { h: 'Trust', t: 'Do not share class links or recordings. If you cannot attend, tell your teacher at least 24 hours before.' },
    ],
    close: { en: 'Whoever takes a path in search of knowledge, Allah makes easy for him a path to Paradise.', ref: 'Muslim 2699' },
  },
  teacher: {
    title: 'Ādāb al-Muʿallim',
    sub: 'Etiquette of the teacher',
    open: { ar: 'خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ', en: 'The best of you are those who learn the Qur\'an and teach it.', ref: 'al-Bukhārī 5027' },
    points: [
      { h: 'Prepare', t: 'Know the week\'s lesson and tasks before class. Start and end on time. Mark the class done the same day.' },
      { h: 'Be gentle', ar: 'فَبِمَا رَحْمَةٍ مِّنَ ٱللَّهِ لِنتَ لَهُمْ ۖ وَلَوْ كُنتَ فَظًّا غَلِيظَ ٱلْقَلْبِ لَٱنفَضُّوا مِنْ حَوْلِكَ', t: '"By mercy from Allah you were gentle with them. Had you been harsh and hard-hearted, they would have left you."', ref: 'Āl ʿImrān 3:159' },
      { h: 'Make it easy', t: '"Make things easy, not difficult. Give good news; do not drive people away."', ref: 'al-Bukhārī 69' },
      { h: 'Correct without shame', t: 'Correct kindly, and never embarrass a student. Of the Prophet ﷺ, Muʿāwiyah ibn al-Ḥakam said: "I never saw a better teacher. He did not scold me, strike me or revile me."', ref: 'Muslim 537' },
      { h: 'Be fair', t: 'Give every student equal attention. Praise effort, not only results.' },
      { h: 'Keep the trust', t: 'Student details, recordings and chats stay private. Keep proper boundaries. "Each of you is a shepherd, and each of you is responsible for his flock."', ref: 'al-Bukhārī 893' },
      { h: 'Report', t: 'Tell the director promptly about any concern for a student\'s welfare.' },
    ],
  },
};

const Ref = ({ children }) => <p className="text-xs text-[var(--mq-ink-faint)]">{children}</p>;
// The site forces text-align: right on [dir="rtl"], so a centred line sits
// in a centred wrapper as an inline block.
const Arabic = ({ children, center }) => (center ? (
  <p className="text-center"><span dir="rtl" lang="ar" className="inline-block font-quran text-xl leading-loose text-[var(--mq-ink)]">{children}</span></p>
) : (
  <p dir="rtl" lang="ar" className="font-quran text-xl leading-loose text-[var(--mq-ink)]">{children}</p>
));

export default function AdabGuide({ who, onClose }) {
  const g = GUIDES[who];
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (!g) return null;
  return (
    <div className={`mashq-vars ${M.MODAL_SCRIM}`} onMouseDown={onClose}>
      <div className={M.MODAL_PANEL} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={g.title}>
        <div className={M.MODAL_HEADER}>
          <div>
            <h2 className={M.HEADING}>{g.title}</h2>
            <p className="text-xs text-[var(--mq-ink-faint)]">{g.sub}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="-mr-1.5 rounded p-1.5 text-[var(--mq-ink-faint)] hover:text-[var(--mq-ink)] mashq-focus"><X className="h-4 w-4" /></button>
        </div>
        <div className="px-5 py-4 text-sm leading-relaxed text-[var(--mq-ink-soft)]">
          <div className="text-center">
            <Arabic center>{g.open.ar}</Arabic>
            <p>"{g.open.en}"</p>
            <Ref>{g.open.ref}</Ref>
          </div>
          <ol className="mt-4 border-t border-[var(--mq-rule)]">
            {g.points.map((p, i) => (
              <li key={p.h} className="border-b border-[var(--mq-rule)] py-3">
                <p className="font-medium text-[var(--mq-ink)]">{i + 1}. {p.h}</p>
                {p.ar && <Arabic>{p.ar}</Arabic>}
                <p>{p.t}</p>
                {p.ref && <Ref>{p.ref}</Ref>}
              </li>
            ))}
          </ol>
          {g.close && (
            <div className="mt-4">
              <p>"{g.close.en}"</p>
              <Ref>{g.close.ref}</Ref>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
