// Handwritten signature for certificates (owner, 2026-12-20). Sign with a finger, a stylus or a mouse.
// Stylus pressure sets the line width; for a finger or a mouse, speed does (faster = thinner), like a pen.
// Saved as a trimmed, transparent PNG through save_my_signature; printed on every certificate.
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../../services/supabase';

const INK = '#1f2a44'; // blue-black ink
const H = 180;

function useMySignature() {
  const [image, setImage] = useState(undefined); // undefined = loading, null = none
  const load = useCallback(() => supabase.rpc('my_signature').then(({ data, error }) => setImage(error ? null : data || null)), []);
  useEffect(() => { load(); }, [load]);
  return { image, setImage, reload: load };
}

function Pad({ onCancel, onSave, busy }) {
  const ref = useRef(null);
  const st = useRef({ drawing: false, pts: [], empty: true, last: null });
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const cv = ref.current;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth;
    cv.width = w * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d');
    g.scale(dpr, dpr);
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = INK; g.fillStyle = INK;
  }, []);

  const pos = (e) => { const r = ref.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp, p: e.pressure }; };
  const width = (a, b, pen) => {
    if (pen && b.p > 0) return 0.8 + b.p * 3.2;
    const v = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, b.t - a.t); // px per ms
    return Math.max(1.1, Math.min(3.2, 3.4 - v * 1.6));
  };

  const down = (e) => {
    e.preventDefault();
    ref.current.setPointerCapture(e.pointerId);
    const p = pos(e);
    st.current = { ...st.current, drawing: true, pts: [p], pen: e.pointerType === 'pen', w: 2.2 };
    const g = ref.current.getContext('2d');
    g.beginPath(); g.arc(p.x, p.y, 1.1, 0, Math.PI * 2); g.fill();
  };
  const move = (e) => {
    const s = st.current;
    if (!s.drawing) return;
    e.preventDefault();
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    const g = ref.current.getContext('2d');
    events.forEach((ev) => {
      const p = pos(ev);
      const pts = s.pts;
      const a = pts[pts.length - 1];
      if (Math.hypot(p.x - a.x, p.y - a.y) < 0.8) return;
      pts.push(p);
      s.w = s.w * 0.65 + width(a, p, s.pen) * 0.35; // smooth the width
      if (pts.length >= 3) {
        // Quadratic curve through the midpoints, for a smooth line.
        const [p0, p1, p2] = pts.slice(-3);
        const m1 = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
        const m2 = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
        g.lineWidth = s.w;
        g.beginPath(); g.moveTo(m1.x, m1.y); g.quadraticCurveTo(p1.x, p1.y, m2.x, m2.y); g.stroke();
      }
    });
    if (s.empty) { s.empty = false; setEmpty(false); }
  };
  const up = () => { st.current.drawing = false; };

  const clear = () => {
    const cv = ref.current;
    cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
    st.current.empty = true; setEmpty(true);
  };

  // Trim to the ink, with a little margin.
  const exportPng = () => {
    const cv = ref.current;
    const g = cv.getContext('2d');
    const { width: w, height: h } = cv;
    const px = g.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (px[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 <= x0) return null;
    const m = 12;
    x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w, x1 + m); y1 = Math.min(h, y1 + m);
    const out = document.createElement('canvas');
    out.width = x1 - x0; out.height = y1 - y0;
    out.getContext('2d').drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  };

  return (
    <div>
      <div className="relative rounded-lg border border-gray-300 bg-white">
        <canvas ref={ref} aria-label="Signature pad: sign with your finger, a stylus or the mouse"
          className="block w-full cursor-crosshair touch-none select-none" style={{ height: H }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} />
        <div className="pointer-events-none absolute inset-x-6 bottom-10 flex items-end gap-2 text-gray-300">
          <span className="text-lg leading-none">×</span>
          <span className="mb-0.5 flex-1 border-b border-gray-300" />
        </div>
        {empty && <p className="pointer-events-none absolute inset-x-0 top-4 text-center text-xs text-gray-400">Sign here with your finger, a stylus or the mouse</p>}
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {onCancel && <button type="button" onClick={onCancel} className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>}
        <button type="button" onClick={clear} disabled={empty} className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40">Clear</button>
        <button type="button" disabled={empty || busy} onClick={() => { const img = exportPng(); if (img) onSave(img); }}
          className="rounded-md bg-wine-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-40">{busy ? 'Saving…' : 'Save signature'}</button>
      </div>
    </div>
  );
}

/** "Signature for certificates": shows the saved signature, or the pad to sign. */
export default function SignatureCard({ role = 'teacher' }) {
  const { image, setImage } = useMySignature();
  const [signing, setSigning] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async (img) => {
    setBusy(true);
    const { error } = await supabase.rpc('save_my_signature', { p_image: img });
    setBusy(false);
    if (error) { toast.error(error.message || 'Could not save the signature'); return; }
    setImage(img); setSigning(false);
    toast.success(img ? 'Signature saved. It will appear on certificates.' : 'Signature removed');
  };

  return (
    <div>
      <p className="text-sm text-gray-500">
        {role === 'director' ? 'Printed above your name on every certificate.' : 'Printed above your name, as instructor, on the certificates of your students.'}
      </p>
      <div className="mt-3">
        {image === undefined ? <p className="text-sm text-gray-500">Loading…</p>
          : signing || !image ? <Pad busy={busy} onSave={save} onCancel={image ? () => setSigning(false) : null} />
            : (
              <>
                <div className="flex h-28 items-center justify-center rounded-lg border border-gray-200 bg-[#fdfbf6] p-3">
                  <img src={image} alt="Your signature" className="max-h-full max-w-full" />
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button type="button" onClick={() => save(null)} disabled={busy} className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-gray-50">Remove</button>
                  <button type="button" onClick={() => setSigning(true)} className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50">Sign again</button>
                </div>
              </>
            )}
      </div>
    </div>
  );
}
