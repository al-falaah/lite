import { useEffect, useRef, useState } from 'react';
import { FileText, Download, ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import { supabase } from '../../services/supabase';
import { stampViewer, pdfFileName } from '../../utils/pdfStamp';

// Lesson PDFs (lesson_chapters.attachments) in the lesson reader. Each file is
// fetched from the private 'lesson-pdfs' bucket, stamped with the reader's
// name and email, then shown page by page (pdf.js, so it also works on phones
// that cannot show PDFs inline) and offered for download as that stamped PDF.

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

async function pdfjs() {
  const lib = await import('pdfjs-dist');
  if (!lib.GlobalWorkerOptions.workerSrc) {
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    lib.GlobalWorkerOptions.workerSrc = worker.default;
  }
  return lib;
}

function PdfPages({ path }) {
  const box = useRef(null);
  const [state, setState] = useState({ status: 'loading', pages: 0 });

  useEffect(() => {
    let cancelled = false;
    let doc = null;
    (async () => {
      try {
        const bytes = await loadStamped(path);
        const lib = await pdfjs();
        doc = await lib.getDocument({ data: bytes.slice() }).promise;
        if (cancelled) return;
        setState({ status: 'ready', pages: doc.numPages });
        const el = box.current;
        el.replaceChildren();
        const width = el.clientWidth || 800;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        for (let i = 1; i <= doc.numPages && !cancelled; i++) {
          const page = await doc.getPage(i);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: (width / base.width) * dpr });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.style.width = '100%';
          canvas.style.height = 'auto';
          canvas.className = 'block rounded-md shadow-sm border border-black/10 bg-white';
          canvas.setAttribute('aria-label', `Page ${i}`);
          el.appendChild(canvas);
          await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
        }
      } catch (e) {
        console.error('Could not show lesson PDF:', e);
        if (!cancelled) setState({ status: 'error', pages: 0 });
      }
    })();
    return () => {
      cancelled = true;
      doc?.destroy();
    };
  }, [path]);

  return (
    <div className="mt-3">
      {state.status === 'loading' && (
        <p className="flex items-center gap-2 text-sm text-[var(--mq-ink-faint)] py-6 justify-center">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading slides…
        </p>
      )}
      {state.status === 'error' && (
        <p className="text-sm text-red-700 py-4 text-center">Could not load this PDF. Please refresh and try again.</p>
      )}
      <div ref={box} className="space-y-3 select-none" onContextMenu={(e) => e.preventDefault()} />
    </div>
  );
}

function PdfItem({ file, startOpen }) {
  const [open, setOpen] = useState(startOpen);
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const bytes = await loadStamped(file.path);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = pdfFileName(file.name);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      console.error('Could not download lesson PDF:', e);
      alert('Could not download this PDF. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-[var(--mq-rule)] bg-[var(--mq-paper-raised)] p-3">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex-1 min-w-0 flex items-center gap-2 text-left mashq-focus"
        >
          {open ? <ChevronDown className="h-4 w-4 shrink-0 text-[var(--mq-ink-faint)]" /> : <ChevronRight className="h-4 w-4 shrink-0 text-[var(--mq-ink-faint)]" />}
          <FileText className="h-5 w-5 shrink-0 text-[var(--mq-accent-deep)]" />
          <span className="truncate text-sm font-medium text-[var(--mq-ink)]">{file.name}</span>
          {file.size ? <span className="shrink-0 text-xs text-[var(--mq-ink-faint)]">{(file.size / 1048576).toFixed(1)} MB</span> : null}
        </button>
        <button
          type="button"
          onClick={download}
          disabled={busy}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-md border border-[var(--mq-rule)] px-2.5 py-1.5 text-xs font-medium text-[var(--mq-ink-soft)] hover:text-[var(--mq-ink)] disabled:opacity-60 mashq-focus"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          Download PDF
        </button>
      </div>
      {open && <PdfPages path={file.path} />}
    </div>
  );
}

export default function LessonPdfs({ attachments, openFirst }) {
  const files = Array.isArray(attachments) ? attachments.filter((f) => f?.path) : [];
  if (!files.length) return null;
  return (
    <div className="space-y-2">
      {files.map((f, i) => (
        <PdfItem key={f.path} file={f} startOpen={openFirst && i === 0} />
      ))}
      <p className="text-[11px] text-[var(--mq-ink-faint)]">
        © The FastTrack Madrasah. These notes are for your own study; your copy is marked with your name. Please do not share them.
      </p>
    </div>
  );
}
