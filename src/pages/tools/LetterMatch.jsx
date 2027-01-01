import { Suspense, lazy, useState } from 'react';
import ToolSeo from '../../components/tools/ToolSeo';
import ToolTitle from '../../components/tools/ToolTitle';

const LetterMatchBody = lazy(() => import('../../features/letters/LetterMatchBody'));

/** Letter Match: read letters, signs and words quickly. One level for each QARI week. */
export default function LetterMatch() {
  const [playing, setPlaying] = useState(false);
  return (
    <>
      <ToolSeo
        path="/tools/letter-match"
        title="Letter Match: learn to read Arabic letters quickly | The FastTrack Madrasah"
        name="Letter Match"
        description="A free game for recognising Arabic letters in every shape, then vowels, signs and whole words from the Qur'an. 52 short levels."
      />
      <div className={`border-b border-gray-200 bg-white ${playing ? 'hidden sm:block' : ''}`}>
        <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10"><ToolTitle path="/tools/letter-match" /></div>
      </div>
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        <Suspense fallback={<p className="text-sm text-gray-500">Loading…</p>}><LetterMatchBody onLevel={setPlaying} /></Suspense>
      </div>
    </>
  );
}
