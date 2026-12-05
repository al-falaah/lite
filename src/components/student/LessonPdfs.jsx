import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText, Download, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Loader2,
  ZoomIn, ZoomOut, Maximize2, Minimize2, MoveHorizontal,
} from 'lucide-react';
import { supabase } from '../../services/supabase';
import { stampViewer, pdfFileName } from '../../utils/pdfStamp';

// Lesson PDFs (lesson_chapters.attachments) in the lesson reader. Each file is
// fetched from the private 'lesson-pdfs' bucket, stamped with the reader's
// name and email, then shown in a PDF viewer (pdf.js, so it also works on
// phones that cannot show PDFs inline). Download gives only that stamped PDF.

let viewerIdentity = null; // { name, email } for the signed-in user, fetched once
async function getIdentity() {
  if (viewerIdentity) return viewerIdentity;
  const { data: { user } } = await supabase.auth.getUser();
  let name = user?.user_metadata?.full_name || '';
  if (user) {
    const { data } = await supabase.from('students').select('full_name').eq('auth_user_id', user.id).maybeSingle();
    if (data?.full_name) name = data.full_name;
  }
  viewerIdentity = { name, email: user?.email || '' };
  return viewerIdentity;
}

const stamped = new Map(); // path → Promise<Uint8Array>
function loadStamped(path) {
  if (!stamped.has(path)) {
    const p = (async () => {
      const { data, error } = await supabase.storage.from('lesson-pdfs').download(path);
      if (error) throw error;
      const bytes = new Uint8Array(await data.arrayBuffer());
      return stampViewer(bytes, await getIdentity());
    })();
    p.catch(() => stamped.delete(path));
    stamped.set(path, p);
  }
  return stamped.get(path);
}

// The legacy build: the modern one needs very new browser features
// (Map.getOrInsertComputed, Math.sumPrecise) and its worker silently never
// answers without them, which would leave older phones stuck on "Loading".
async function pdfjs() {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (!lib.GlobalWorkerOptions.workerPort) {
    // Vite bundles the worker as a module worker (one shared port for all PDFs).
    const { default: PdfWorker } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker');
    lib.GlobalWorkerOptions.workerPort = new PdfWorker();
  }
  return lib;
}

async function downloadStamped(file) {
  const bytes = await loadStamped(file.path);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = pdfFileName(file.name);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const GAP = 16; // px between pages and around them

// One page: a placeholder of the right size; the canvas is drawn when the page
// comes near the visible area, and redrawn when the size changes.
function PdfPage({ doc, number, width, height, visible }) {
  const canvasRef = useRef(null);
  const drawn = useRef(0); // width the canvas was last drawn at

  useEffect(() => {
    if (!visible || !doc || drawn.current === width) return undefined;
    let task = null;
    let cancelled = false;
    (async () => {
      try {
        const page = await doc.getPage(number);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: (width / base.width) * dpr });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        task = page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport });
        await task.promise;
        if (!cancelled) drawn.current = width;
      } catch (e) {
        if (e?.name !== 'RenderingCancelledException') console.error(`PDF page ${number}:`, e);
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, number, width, visible]);

  return (
    <div
      data-page={number}
      className="relative mx-auto bg-white shadow-[0_1px_4px_rgba(0,0,0,0.35)]"
      style={{ width, height }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" aria-label={`Page ${number}`} />
    </div>
  );
}

function PdfViewer({ file, onCollapse }) {
  const shell = useRef(null);   // toolbar + pages; goes full screen
  const scroller = useRef(null);
  const [doc, setDoc] = useState(null);
  const [sizes, setSizes] = useState([]); // [{ w, h }] at scale 1, per page
  const [status, setStatus] = useState('loading');
  const [boxWidth, setBoxWidth] = useState(0);
  const [zoom, setZoom] = useState(1); // 1 = fit width
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [visible, setVisible] = useState(() => new Set([1, 2]));
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);

  // Load and stamp the PDF, then read every page's size (cheap, no drawing).
  useEffect(() => {
    let cancelled = false;
    let task = null; // pdf.js loading task; in pdf.js 6 it (not the document) has destroy()
    (async () => {
      try {
        const bytes = await loadStamped(file.path);
        const lib = await pdfjs();
        if (cancelled) return;
        task = lib.getDocument({ data: bytes.slice() });
        const loaded = await task.promise;
        const s = [];
        for (let i = 1; i <= loaded.numPages; i++) {
          const v = (await loaded.getPage(i)).getViewport({ scale: 1 });
          s.push({ w: v.width, h: v.height });
        }
        if (cancelled) return;
        setSizes(s);
        setDoc(loaded);
        setStatus('ready');
      } catch (e) {
        console.error('Could not show lesson PDF:', e);
        if (!cancelled) setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
      // Never let clean-up break leaving the lesson.
      try { task?.destroy()?.catch?.(() => {}); } catch { /* ignore */ }
    };
  }, [file.path]);

  // Fit-to-width follows the viewer's width (window resize, full screen).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setBoxWidth(el.clientWidth));
    ro.observe(el);
    setBoxWidth(el.clientWidth);
    return () => ro.disconnect();
  }, [status]);

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === shell.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const fitWidth = Math.max(200, boxWidth - GAP * 2);
  const maxW = sizes.reduce((m, s) => Math.max(m, s.w), 1);
  const widthOf = (s) => Math.round((fitWidth * zoom * s.w) / maxW);

  // Which pages are on screen (draw those and their neighbours) and which one
  // is the current page (the one crossing the upper third of the viewer).
  const track = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const top = el.scrollTop;
    const bottom = top + el.clientHeight;
    const mark = top + el.clientHeight / 3;
    const next = new Set();
    let current = 1;
    for (const node of el.querySelectorAll('[data-page]')) {
      const n = Number(node.dataset.page);
      const a = node.offsetTop;
      const b = a + node.offsetHeight;
      if (b >= top - el.clientHeight && a <= bottom + el.clientHeight) next.add(n);
      if (a <= mark) current = n;
    }
    setVisible((prev) => (prev.size === next.size && [...next].every((n) => prev.has(n)) ? prev : next));
    setPage(current);
    setPageInput(String(current));
  }, []);

  useEffect(() => { if (status === 'ready') track(); }, [status, zoom, boxWidth, track]);

  const goTo = (n) => {
    const el = scroller.current;
    const node = el?.querySelector(`[data-page="${n}"]`);
    if (node) el.scrollTo({ top: node.offsetTop - GAP, behavior: 'smooth' });
  };

  const changeZoom = (dir) => {
    const el = scroller.current;
    const ratio = el && el.scrollHeight ? el.scrollTop / el.scrollHeight : 0;
    setZoom((z) => {
      const i = ZOOMS.indexOf(z);
      const nz = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (i < 0 ? 2 : i) + dir))];
      return nz;
    });
    // keep roughly the same place in the document after the zoom
    requestAnimationFrame(() => { if (el) el.scrollTop = ratio * el.scrollHeight; });
  };

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else shell.current?.requestFullscreen?.().catch(() => {});
  };

  const onKey = (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (['ArrowRight', 'PageDown'].includes(e.key)) { e.preventDefault(); goTo(Math.min(sizes.length, page + 1)); }
    if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); goTo(Math.max(1, page - 1)); }
  };

  const download = async () => {
    setBusy(true);
    try { await downloadStamped(file); } catch (e) {
      console.error('Could not download lesson PDF:', e);
      alert('Could not download this PDF. Please try again.');
    } finally { setBusy(false); }
  };

  const btn = 'inline-flex items-center justify-center h-8 min-w-8 px-1.5 rounded text-gray-200 hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-transparent';
  const total = sizes.length;

  return (
    <div
      ref={shell}
      className={`flex flex-col overflow-hidden bg-[#3b3e43] ${full ? 'h-screen w-screen' : 'rounded-xl border border-black/20 shadow-sm'}`}
    >
      {/* Toolbar */}
      <div className="flex items-center gap-1 sm:gap-2 h-11 px-2 sm:px-3 bg-[#25272b] text-gray-200 text-sm select-none">
        <button type="button" onClick={onCollapse} className={btn} title="Hide slides" aria-label="Hide slides">
          <ChevronUp className="h-4 w-4" />
        </button>
        <FileText className="hidden sm:block h-4 w-4 shrink-0 text-gray-400" />
        <span className="min-w-0 flex-1 truncate font-medium" title={file.name}>{file.name}</span>

        <div className="flex items-center gap-0.5">
          <button type="button" className={btn} onClick={() => goTo(page - 1)} disabled={page <= 1} aria-label="Previous page">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const n = Math.min(total, Math.max(1, parseInt(pageInput, 10) || page));
              goTo(n);
            }}
            className="flex items-center gap-1 tabular-nums"
          >
            <input
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ''))}
              onBlur={() => setPageInput(String(page))}
              inputMode="numeric"
              aria-label="Page number"
              className="w-9 h-7 rounded bg-black/30 border border-white/10 text-center text-gray-100 text-sm focus:outline-none focus:border-white/40"
            />
            <span className="text-gray-400">/ {total || '…'}</span>
          </form>
          <button type="button" className={btn} onClick={() => goTo(page + 1)} disabled={page >= total} aria-label="Next page">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <span className="hidden sm:block w-px h-5 bg-white/15" />
        <div className="hidden sm:flex items-center gap-0.5">
          <button type="button" className={btn} onClick={() => changeZoom(-1)} disabled={zoom <= ZOOMS[0]} aria-label="Zoom out">
            <ZoomOut className="h-4 w-4" />
          </button>
          <button type="button" className={`${btn} w-12 text-xs tabular-nums`} onClick={() => setZoom(1)} title="Fit to width">
            {zoom === 1 ? <MoveHorizontal className="h-4 w-4" /> : `${Math.round(zoom * 100)}%`}
          </button>
          <button type="button" className={btn} onClick={() => changeZoom(1)} disabled={zoom >= ZOOMS[ZOOMS.length - 1]} aria-label="Zoom in">
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
        <span className="w-px h-5 bg-white/15" />
        <button type="button" className={btn} onClick={download} disabled={busy} title="Download PDF" aria-label="Download PDF">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        </button>
        <button type="button" className={btn} onClick={toggleFull} title={full ? 'Exit full screen' : 'Full screen'} aria-label={full ? 'Exit full screen' : 'Full screen'}>
          {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </div>

      {/* Pages */}
      <div
        ref={scroller}
        onScroll={track}
        onKeyDown={onKey}
        onContextMenu={(e) => e.preventDefault()}
        tabIndex={0}
        className={`overflow-auto select-none focus:outline-none [color-scheme:dark] ${full ? 'flex-1' : 'h-[70vh] sm:h-[78vh]'}`}
        style={{ padding: GAP }}
      >
        {status === 'loading' && (
          <p className="flex items-center justify-center gap-2 h-full text-sm text-gray-300">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading slides…
          </p>
        )}
        {status === 'error' && (
          <p className="flex items-center justify-center h-full text-sm text-red-200 text-center px-4">
            Could not load this PDF. Please refresh and try again.
          </p>
        )}
        {status === 'ready' && boxWidth > 0 && (
          <div className="flex flex-col items-center" style={{ gap: GAP, minWidth: 'min-content' }}>
            {sizes.map((s, i) => {
              const w = widthOf(s);
              return (
                <PdfPage
                  key={i}
                  doc={doc}
                  number={i + 1}
                  width={w}
                  height={Math.round((w * s.h) / s.w)}
                  visible={visible.has(i + 1)}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function PdfItem({ file, startOpen }) {
  const [open, setOpen] = useState(startOpen);
  const [busy, setBusy] = useState(false);

  if (open) return <PdfViewer file={file} onCollapse={() => setOpen(false)} />;

  const download = async () => {
    setBusy(true);
    try { await downloadStamped(file); } catch (e) {
      console.error('Could not download lesson PDF:', e);
      alert('Could not download this PDF. Please try again.');
    } finally { setBusy(false); }
  };

  return (
    <div className="flex items-center gap-3 rounded-xl border border-[var(--mq-rule)] bg-[var(--mq-paper-raised)] px-3 py-2.5">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex-1 min-w-0 flex items-center gap-3 text-left mashq-focus"
      >
        <span className="shrink-0 flex h-10 w-8 items-center justify-center rounded bg-red-600 text-[9px] font-bold tracking-wide text-white shadow-sm">PDF</span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-[var(--mq-ink)]">{file.name}</span>
          <span className="block text-xs text-[var(--mq-ink-faint)]">
            {file.size ? `${(file.size / 1048576).toFixed(1)} MB · ` : ''}Open slides
          </span>
        </span>
        <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-[var(--mq-ink-faint)]" />
      </button>
      <button
        type="button"
        onClick={download}
        disabled={busy}
        className="shrink-0 inline-flex items-center gap-1.5 rounded-md border border-[var(--mq-rule)] px-2.5 py-1.5 text-xs font-medium text-[var(--mq-ink-soft)] hover:text-[var(--mq-ink)] disabled:opacity-60 mashq-focus"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
        <span className="hidden sm:inline">Download</span>
      </button>
    </div>
  );
}

export default function LessonPdfs({ attachments, openFirst }) {
  const files = Array.isArray(attachments) ? attachments.filter((f) => f?.path) : [];
  if (!files.length) return null;
  return (
    <div className="space-y-3">
      {files.map((f, i) => (
        <PdfItem key={f.path} file={f} startOpen={openFirst && i === 0} />
      ))}
      <p className="text-[11px] text-[var(--mq-ink-faint)]">
        © The FastTrack Madrasah. These notes are for your own study; your copy is marked with your name. Please do not share them.
      </p>
    </div>
  );
}
