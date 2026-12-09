import { Mic, Pause, Play, Square } from 'lucide-react';
import VoiceNote from '../common/VoiceNote';
import { fmtTime } from '../../hooks/useRecorder';

const BTN = 'inline-flex items-center justify-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
const BTN_PRIMARY = 'inline-flex items-center justify-center gap-1.5 rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:bg-gray-200 disabled:text-gray-400';

/** Record → pause/resume → finish → listen back. `recorder` is useRecorder(). */
export default function RecordBox({ recorder, startLabel = 'Start recording', big = false }) {
  const { state } = recorder;
  if (!recorder.supported) return <p className="text-sm text-red-700">This browser cannot record audio. Try Chrome or Safari.</p>;
  return (
    <div>
      {recorder.error && <p className="mb-2 text-sm text-red-700">{recorder.error}</p>}
      {state === 'idle' && !recorder.blob && (
        <button type="button" onClick={recorder.start} className={big ? `${BTN_PRIMARY} w-full py-3` : BTN}><Mic className="h-4 w-4" /> {startLabel}</button>
      )}
      {(state === 'recording' || state === 'paused') && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-gray-200 bg-gray-50 px-3 py-2">
          <span className="flex items-center gap-2 text-sm text-gray-700">
            <span className={`h-2 w-2 rounded-full ${state === 'recording' ? 'animate-pulse bg-red-500' : 'bg-gray-400'}`} />
            <span className="tabular-nums">{fmtTime(recorder.elapsed)}</span>
            {state === 'recording' && <span className="h-1.5 w-16 overflow-hidden rounded-full bg-gray-200"><span className="block h-full bg-wine-600" style={{ width: `${Math.round(recorder.level * 100)}%` }} /></span>}
          </span>
          <span className="flex gap-2">
            {state === 'recording'
              ? <button type="button" onClick={recorder.pause} className={BTN}><Pause className="h-3.5 w-3.5" /> Pause</button>
              : <button type="button" onClick={recorder.resume} className={BTN}><Play className="h-3.5 w-3.5" /> Resume</button>}
            <button type="button" onClick={recorder.stop} className={BTN_PRIMARY}><Square className="h-3.5 w-3.5 fill-current" /> Finish</button>
          </span>
        </div>
      )}
      {recorder.blob && recorder.blobUrl && state === 'done' && <VoiceNote audioUrl={recorder.blobUrl} knownDuration={recorder.elapsed} onDelete={recorder.reset} />}
    </div>
  );
}
