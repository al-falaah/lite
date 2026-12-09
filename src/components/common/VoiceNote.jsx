import { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, Trash2, Loader2 } from 'lucide-react';

// knownDuration: seconds, for a fresh recording whose file has no duration yet.
// onPlay: called the first time playback starts.
export default function VoiceNote({ audioUrl, color = 'emerald', onDelete, compact = false, knownDuration, onPlay }) {
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(knownDuration || 0);
  const playedRef = useRef(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  draggingRef.current = dragging;
  const audioRef = useRef(null);
  const barRef = useRef(null);

  // Like a WhatsApp voice note: download the whole file and learn its length
  // before the play button is live, so the first tap always plays from the start.
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!audioUrl) return undefined;
    let live = true;
    let localUrl = null;
    let audio = null;
    let probing = false;
    let fallback = null;
    setReady(false);
    setFailed(false);
    setPlaying(false);
    setCurrentTime(0);

    const markReady = () => {
      if (!live) return;
      clearTimeout(fallback);
      setReady(true);
    };
    const onMeta = () => {
      if (probing) return;
      // Chrome's MediaRecorder WebM files report duration Infinity until the
      // whole file is read; seeking far past the end makes it compute it.
      if (audio.duration === Infinity && !knownDuration) {
        probing = true;
        audio.currentTime = 1e101;
        return;
      }
      if (audio.duration && isFinite(audio.duration)) setDuration(audio.duration);
      markReady();
    };
    const onSeeked = () => {
      if (!probing) return;
      if (audio.currentTime !== 0) {
        if (isFinite(audio.duration)) setDuration(audio.duration);
        audio.currentTime = 0; // back to the start; the next seeked ends the probe
        return;
      }
      probing = false;
      markReady();
    };
    const onTime = () => { if (!probing && !draggingRef.current) setCurrentTime(audio.currentTime); };
    const onEnd = () => { setPlaying(false); setCurrentTime(0); audio.currentTime = 0; };
    const onError = () => { if (live && !ready) { setFailed(true); setReady(true); } };

    (async () => {
      let src = audioUrl;
      if (!audioUrl.startsWith('blob:')) {
        try {
          const res = await fetch(audioUrl);
          if (!res.ok) throw new Error(res.status);
          localUrl = URL.createObjectURL(await res.blob());
          src = localUrl;
        } catch {
          src = audioUrl; // stream it instead
        }
      }
      if (!live) { if (localUrl) URL.revokeObjectURL(localUrl); return; }
      audio = new Audio();
      audio.preload = 'auto';
      audio.addEventListener('loadedmetadata', onMeta);
      audio.addEventListener('durationchange', onMeta);
      audio.addEventListener('seeked', onSeeked);
      audio.addEventListener('timeupdate', onTime);
      audio.addEventListener('ended', onEnd);
      audio.addEventListener('error', onError);
      audio.src = src;
      audioRef.current = audio;
      // Never leave the button spinning: after 8 seconds, let it play anyway.
      fallback = setTimeout(() => { probing = false; if (audio) audio.currentTime = 0; markReady(); }, 8000);
    })();

    return () => {
      live = false;
      clearTimeout(fallback);
      if (audio) {
        audio.pause();
        audio.removeEventListener('loadedmetadata', onMeta);
        audio.removeEventListener('durationchange', onMeta);
        audio.removeEventListener('seeked', onSeeked);
        audio.removeEventListener('timeupdate', onTime);
        audio.removeEventListener('ended', onEnd);
        audio.removeEventListener('error', onError);
        audio.src = '';
      }
      audioRef.current = null;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !ready) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }
    audio.play().then(() => {
      setPlaying(true);
      if (!playedRef.current) { playedRef.current = true; onPlay?.(); }
    }).catch((e) => { console.error('Playback failed:', e); setFailed(true); });
  };

  // Seek by click or drag
  const seekTo = useCallback((clientX) => {
    if (!barRef.current || !audioRef.current || !duration) return;
    const rect = barRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    audioRef.current.currentTime = pct * duration;
    setCurrentTime(pct * duration);
  }, [duration]);

  const handlePointerDown = (e) => {
    setDragging(true);
    seekTo(e.clientX);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handlePointerMove = (e) => { if (dragging) seekTo(e.clientX); };
  const handlePointerUp = () => setDragging(false);

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  const fmt = (s) => {
    if (!s || !isFinite(s)) return '0:00';
    const m = Math.floor(s / 60);
    return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  };

  const palettes = {
    blue: { bg: 'bg-blue-50', fill: 'bg-blue-500', btn: 'bg-blue-500', track: 'bg-blue-200', dot: 'bg-blue-600', time: 'text-gray-500' },
    emerald: { bg: 'bg-emerald-50', fill: 'bg-emerald-500', btn: 'bg-emerald-500', track: 'bg-emerald-200', dot: 'bg-emerald-600', time: 'text-gray-500' },
    // Mashq world: deep teal on warm paper, ink-toned labels.
    mashq: { bg: 'bg-[var(--mq-paper-sunk)]', fill: 'bg-[var(--mq-accent)]', btn: 'bg-[var(--mq-accent)]', track: 'bg-[var(--mq-rule)]', dot: 'bg-[var(--mq-accent)]', time: 'text-[var(--mq-ink-faint)]' },
  };
  const palette = palettes[color] || palettes.emerald;

  const sz = compact ? 'px-2.5 py-1.5 gap-2' : 'px-3 py-2 gap-2.5';
  const btnSz = compact ? 'w-6 h-6' : 'w-7 h-7';
  const iconSz = compact ? 'h-2.5 w-2.5' : 'h-3 w-3';

  const isMashq = color === 'mashq';
  return (
    <div className={`flex items-center ${sz} ${isMashq ? 'rounded-lg border border-[var(--mq-rule)]' : 'rounded-lg'} ${palette.bg}`}>
      {/* Play / Pause */}
      <button
        onClick={togglePlay}
        disabled={!ready}
        aria-label={!ready ? 'Loading audio' : playing ? 'Pause' : 'Play'}
        className={`flex-shrink-0 ${btnSz} rounded-full ${palette.btn} ${isMashq ? "text-[var(--mq-on-accent)]" : "text-white"} flex items-center justify-center shadow-sm disabled:opacity-70`}
      >
        {!ready
          ? <Loader2 className={`${iconSz} animate-spin`} />
          : playing
            ? <Pause className={iconSz} />
            : <Play className={`${iconSz} ml-0.5`} />}
      </button>

      {/* Seekable progress bar */}
      <div className="flex-1 min-w-0">
        <div
          ref={barRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className={`relative ${compact ? 'h-1' : 'h-1.5'} ${palette.track} rounded-full cursor-pointer touch-none select-none`}
        >
          <div
            className={`absolute top-0 left-0 h-full ${palette.fill} rounded-full`}
            style={{ width: `${progress}%` }}
          />
          <div
            className={`absolute top-1/2 -translate-y-1/2 ${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} ${palette.dot} rounded-full shadow`}
            style={{ left: `max(0px, min(calc(100% - ${compact ? 10 : 12}px), calc(${progress}% - ${compact ? 5 : 6}px)))` }}
          />
        </div>
        <div className="flex justify-between mt-0.5">
          <span className={`text-xs tabular-nums ${palette.time} ${isMashq ? "" : ''}`}>{failed ? 'Could not play this audio' : !ready ? 'Loading…' : fmt(currentTime)}</span>
          <span className={`text-xs tabular-nums ${palette.time} ${isMashq ? "" : ''}`}>{fmt(duration)}</span>
        </div>
      </div>

      {/* Delete */}
      {onDelete && (
        <button
          onClick={onDelete}
          className="flex-shrink-0 p-1 text-gray-400 hover:text-red-500 transition-colors"
        >
          <Trash2 className={iconSz} />
        </button>
      )}
    </div>
  );
}
