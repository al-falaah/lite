import { Suspense, lazy, useState } from 'react';
import { toast } from 'sonner';
import { playLevel, savePlay } from '../../services/courseItems';

const LetterGame = lazy(() => import('../../features/letters/LetterGame'));

/** The week's optional Letter Match game. Without student it can be tried but is not saved. */
export default function PlayItem({ item, saved, student, onSaved }) {
  const [unsaved, setUnsaved] = useState(null); // a finished game that did not reach the server

  const save = async (result) => {
    if (!student) return;
    try {
      onSaved?.(item.id, await savePlay(item.id, result));
      setUnsaved(null);
    } catch (e) {
      console.error('Could not save the game:', e);
      setUnsaved(result);
      toast.error('Could not save your result. Check your connection and try again.');
    }
  };

  return (
    <div>
      <Suspense fallback={<p className="text-sm text-gray-500">Loading…</p>}>
        <LetterGame level={playLevel(item)} missed={saved?.missed} onDone={save}
          best={saved ? { right: saved.best_right, total: saved.best_total, seconds: saved.best_seconds } : null} />
      </Suspense>
      {unsaved && <p className="mt-4 text-sm text-red-700" role="status">Your result is not saved. <button type="button" onClick={() => save(unsaved)} className="font-medium underline">Try again</button></p>}
      <p className="mt-8 text-sm text-gray-500">{student ? 'This is optional. Your teacher can see your best result and what to practise.' : 'Students play here. This is optional, and nothing is saved in this preview.'}</p>
    </div>
  );
}
