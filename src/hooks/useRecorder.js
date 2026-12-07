import { useCallback, useEffect, useRef, useState } from 'react';

// Voice recorder for recitation, shared by the student and teacher screens.
//
// - No time limit. Pause and resume.
// - Recitation-friendly capture: the browser's noise suppression, auto gain and
//   echo cancellation are switched off, since they flatten or cut a reciter's
//   voice. Opus at 64 kbps mono (about 0.5 MB a minute).
// - Keeps the screen awake while recording (where supported) and warns before
//   leaving the page with a recording that has not been sent.
// - Reports the recorded length itself, because Chrome's WebM files have no
//   duration in their header.

const BITRATE = 64000;

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return '';
}

function micError(e) {
  if (e?.name === 'NotAllowedError') return 'Microphone access was blocked. Allow it in your browser settings and try again.';
  if (e?.name === 'NotFoundError') return 'No microphone found.';
  if (e?.name === 'NotReadableError') return 'The microphone is being used by another app.';
  return 'Could not start the microphone.';
}

export default function useRecorder({ onStateChange } = {}) {
  const [state, setState] = useState('idle'); // idle | recording | paused | done
  const [elapsed, setElapsed] = useState(0); // seconds recorded (excludes pauses)
  const [level, setLevel] = useState(0); // 0..1 input level
  const [blob, setBlob] = useState(null);
  const [blobUrl, setBlobUrl] = useState(null);
  const [error, setError] = useState(null);

  const mr = useRef(null);
  const stream = useRef(null);
  const chunks = useRef([]);
  const ticker = useRef(null);
  const ctx = useRef(null);
  const raf = useRef(null);
  const wakeLock = useRef(null);
  const startedAt = useRef(0);
  const banked = useRef(0); // ms recorded before the current run
  const urlRef = useRef(null);

  const supported = typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && pickMime() !== null;

  const notify = useCallback((s) => { setState(s); onStateChange?.(s); }, [onStateChange]);

  const now = () => (state === 'recording' ? banked.current + (performance.now() - startedAt.current) : banked.current);

  const stopMeter = () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    setLevel(0);
  };

  const releaseAll = useCallback(() => {
    if (ticker.current) clearInterval(ticker.current);
    ticker.current = null;
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    if (ctx.current) ctx.current.close().catch(() => {});
    ctx.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    wakeLock.current?.release?.().catch(() => {});
    wakeLock.current = null;
    setLevel(0);
  }, []);

  const startMeter = (s) => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const c = new Ctx();
      const analyser = c.createAnalyser();
      analyser.fftSize = 512;
      c.createMediaStreamSource(s).connect(analyser);
      ctx.current = c;
      const buf = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
        setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 3.2));
        raf.current = requestAnimationFrame(tick);
      };
      tick();
    } catch { /* meter is optional */ }
  };

  const keepAwake = async () => {
    try { wakeLock.current = await navigator.wakeLock?.request('screen'); } catch { /* not supported or denied */ }
  };

  const start = async () => {
    setError(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      stream.current = s;
      const mime = pickMime();
      const rec = new MediaRecorder(s, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: BITRATE });
      chunks.current = [];
      rec.ondataavailable = (e) => { if (e.data?.size) chunks.current.push(e.data); };
      rec.onstop = () => {
        const b = new Blob(chunks.current, { type: rec.mimeType || mime || 'audio/webm' });
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = URL.createObjectURL(b);
        setBlob(b);
        setBlobUrl(urlRef.current);
        releaseAll();
        notify('done');
      };
      mr.current = rec;
      rec.start(1000);
      banked.current = 0;
      startedAt.current = performance.now();
      setElapsed(0);
      setBlob(null);
      setBlobUrl(null);
      ticker.current = setInterval(() => {
        setElapsed(Math.floor((banked.current + performance.now() - startedAt.current) / 1000));
      }, 250);
      startMeter(s);
      keepAwake();
      notify('recording');
    } catch (e) {
      console.error(e);
      releaseAll();
      setError(micError(e));
    }
  };

  const pause = () => {
    if (mr.current?.state !== 'recording') return;
    mr.current.pause();
    banked.current += performance.now() - startedAt.current;
    if (ticker.current) clearInterval(ticker.current);
    ticker.current = null;
    stopMeter();
    setElapsed(Math.floor(banked.current / 1000));
    notify('paused');
  };

  const resume = () => {
    if (mr.current?.state !== 'paused') return;
    mr.current.resume();
    startedAt.current = performance.now();
    ticker.current = setInterval(() => {
      setElapsed(Math.floor((banked.current + performance.now() - startedAt.current) / 1000));
    }, 250);
    if (stream.current) startMeter(stream.current);
    notify('recording');
  };

  const stop = () => {
    if (!mr.current || mr.current.state === 'inactive') return;
    banked.current = now();
    setElapsed(Math.floor(banked.current / 1000));
    mr.current.stop();
  };

  const reset = () => {
    if (mr.current && mr.current.state !== 'inactive') {
      mr.current.onstop = null;
      mr.current.stop();
    }
    releaseAll();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    chunks.current = [];
    banked.current = 0;
    setBlob(null);
    setBlobUrl(null);
    setElapsed(0);
    notify('idle');
  };

  // Re-take the wake lock when the tab becomes visible again while recording.
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible' && state === 'recording') keepAwake(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [state]);

  // Warn before leaving with an unsent or in-progress recording.
  useEffect(() => {
    if (state === 'idle') return undefined;
    const onLeave = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [state]);

  // Clean up on unmount.
  useEffect(() => () => {
    if (mr.current && mr.current.state !== 'inactive') { mr.current.onstop = null; mr.current.stop(); }
    releaseAll();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, [releaseAll]);

  return { supported, state, elapsed, level, blob, blobUrl, error, start, pause, resume, stop, reset };
}

export const fmtTime = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

export const audioExt = (type = '') => (type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm');
