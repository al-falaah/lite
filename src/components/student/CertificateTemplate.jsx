// Certificate and academic record (owner, 2026-12-20; mockup docs/mockups/certificate-mockup.html, version B).
// Page 1: the bilingual certificate (no scores on it). Page 2: the academic record with the scores.
// Both go into one A4 landscape PDF. Laid out at 1122 x 793 px (A4 at 96 dpi) and drawn with html2canvas.
import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import QRCode from 'qrcode';
import { supabase } from '../../services/supabase';
import { PROGRAMS } from '../../config/programs';

const SITE = 'https://www.tftmadrasah.nz';
const DISTINCTION = 80; // overall result for "with Distinction" (owner, 2026-12-20)
const WINE = '#57202a'; // deep maroon for headings and the frame
const ACCENT = '#7a2e39'; // the site's wine, for the Arabic and accents
const GOLD = '#b8975a';
const INK = '#1c1917';
const SERIF = "'EB Garamond', Garamond, 'Times New Roman', serif";
const ARABIC = "'Amiri', 'Noto Naskh Arabic', serif";
const SANS = "'Inter', system-ui, sans-serif";

const PROGRAM_DETAILS = {
  qari: { name: "Qur'an & Arabic Reading Literacy", arabic: 'محو أمية قراءة القرآن والعربية' },
  tajweed: { name: 'Tajweed Mastery Program', arabic: 'برنامج إتقان التجويد' },
  essentials: { name: 'Essential Arabic & Islamic Studies', arabic: 'الدراسات الأساسية في اللغة العربية والعلوم الإسلامية' },
};

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth',
  'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth', 'twenty-first',
  'twenty-second', 'twenty-third', 'twenty-fourth', 'twenty-fifth', 'twenty-sixth', 'twenty-seventh', 'twenty-eighth',
  'twenty-ninth', 'thirtieth', 'thirty-first'];
const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const under100 = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`);
const yearWords = (y) => `two thousand${y % 100 ? ` and ${under100(y % 100)}` : ''}`;

// The issue date in New Zealand: parts, written out, and the Hijri date in Arabic.
function dates(iso) {
  const d = new Date(iso);
  const nz = (o) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', ...o }).format(d);
  const day = Number(nz({ day: 'numeric' }));
  const year = Number(nz({ year: 'numeric' }));
  return {
    words: `the ${ORDINALS[day - 1]} day of ${nz({ month: 'long' })}, ${yearWords(year)}`,
    short: nz({ day: 'numeric', month: 'long', year: 'numeric' }),
    hijri: new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab', { timeZone: 'Pacific/Auckland', day: 'numeric', month: 'long', year: 'numeric' }).format(d),
  };
}

const pct = (n) => `${Number(n).toFixed(1)}%`;

function Frame() {
  return (
    <>
      <div style={{ position: 'absolute', inset: 18, border: `2.5px solid ${WINE}` }} />
      <div style={{ position: 'absolute', inset: 24, border: `0.75px solid ${WINE}` }} />
      <div style={{ position: 'absolute', inset: 30, border: `0.75px solid ${GOLD}` }} />
    </>
  );
}

// Gold foil seal, drawn on a canvas and shown as an image (html2canvas copies an image exactly).
// Notched foil edge, metallic sheen, embossed rings and letters, the logo pressed into the gold.
function drawSeal(size, logo) {
  const S = 4, W = size * S, c = W / 2;
  const cv = document.createElement('canvas');
  cv.width = cv.height = W;
  const g = cv.getContext('2d');
  const R = c - 2 * S;

  const sheen = () => {
    const cg = g.createConicGradient(-Math.PI / 3, c, c);
    const stops = ['#f8e7a6', '#b8893a', '#fff3c4', '#9c7330', '#f1d98c', '#a77d34', '#fbecb4', '#94692a', '#f8e7a6'];
    stops.forEach((s, i) => cg.addColorStop(i / (stops.length - 1), s));
    return cg;
  };

  // Notched edge (like a foil sticker)
  const teeth = 60;
  g.save();
  g.shadowColor = 'rgba(40,25,5,.45)'; g.shadowBlur = 3 * S; g.shadowOffsetY = 1.2 * S;
  g.beginPath();
  for (let i = 0; i <= teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const r = i % 2 ? R - 3.2 * S : R;
    g.lineTo(c + r * Math.cos(a), c + r * Math.sin(a));
  }
  g.closePath();
  g.fillStyle = sheen();
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(110,78,25,.7)'; g.lineWidth = 0.5 * S; g.stroke();

  // Raised rim and inner disc
  const ring = (r, w, col) => { g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
  const disc = (r, fill) => { g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
  const rim = R - 6 * S;
  ring(rim, 1.6 * S, '#7d5a20');
  ring(rim - 1.2 * S, 0.8 * S, 'rgba(255,248,215,.9)');

  const inner = R - 25 * S;
  // Band for the lettering: slightly darker, matte gold
  const band = g.createRadialGradient(c - R * 0.3, c - R * 0.35, R * 0.1, c, c, R);
  band.addColorStop(0, '#e9cd82'); band.addColorStop(0.6, '#c49a4a'); band.addColorStop(1, '#8f6827');
  g.beginPath(); g.arc(c, c, rim - 2 * S, 0, Math.PI * 2); g.fillStyle = band; g.fill();

  // Embossed inner ring (dark below, light above)
  g.save(); g.translate(0, 0.6 * S); ring(inner, 1.1 * S, 'rgba(90,62,18,.85)'); g.restore();
  g.save(); g.translate(0, -0.6 * S); ring(inner, 0.7 * S, 'rgba(255,246,205,.95)'); g.restore();

  // Centre disc: bright polished gold
  const centre = g.createRadialGradient(c - inner * 0.4, c - inner * 0.45, inner * 0.05, c, c, inner);
  centre.addColorStop(0, '#fff6cf'); centre.addColorStop(0.35, '#f0d488'); centre.addColorStop(0.75, '#c99d48'); centre.addColorStop(1, '#a67b31');
  disc(inner - 1 * S, centre);

  // Dots between the rings
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2, r = inner + 2.6 * S;
    g.beginPath(); g.arc(c + r * Math.cos(a), c + r * Math.sin(a), 0.45 * S, 0, Math.PI * 2);
    g.fillStyle = 'rgba(95,66,20,.8)'; g.fill();
  }

  // Lettering round the band, embossed
  // Each letter takes an arc as wide as the letter, spread evenly round the band.
  const parts = ['THE FASTTRACK MADRASAH', 'NEW ZEALAND'];
  const tr = (rim + inner) / 2 + 0.4 * S;
  g.font = `600 ${8.4 * S}px "EB Garamond", Georgia, serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const chars = parts.flatMap(t => [...t, '  ', '✦', '  ']).map(ch => ({ ch, w: g.measureText(ch).width }));
  const gap = (2 * Math.PI * tr - chars.reduce((n, x) => n + x.w, 0)) / chars.length;
  const topArc = chars.slice(0, parts[0].length).reduce((n, x) => n + x.w + gap, -gap);
  let at = -Math.PI / 2 - topArc / 2 / tr; // the school name sits centred on top
  chars.forEach(({ ch, w }) => {
    const a = at + (w / 2) / tr;
    at += (w + gap) / tr;
    g.save();
    g.translate(c + tr * Math.cos(a), c + tr * Math.sin(a));
    g.rotate(a + Math.PI / 2);
    g.fillStyle = 'rgba(255,245,200,.85)'; g.fillText(ch, 0, -0.45 * S);
    g.fillStyle = '#4a3410'; g.fillText(ch, 0, 0.2 * S);
    g.restore();
  });

  // Logo set into the gold: highlight and shadow round it, then the logo in its own colours
  if (logo) {
    const L = inner * 1.15, x = c - L / 2, y = c - L / 2;
    const tint = (col) => {
      const t = document.createElement('canvas'); t.width = t.height = Math.ceil(L);
      const tg = t.getContext('2d');
      tg.drawImage(logo, 0, 0, L, L);
      tg.globalCompositeOperation = 'source-in'; tg.fillStyle = col; tg.fillRect(0, 0, L, L);
      return t;
    };
    g.drawImage(tint('rgba(255,250,220,.95)'), x + 0.7 * S, y + 0.9 * S);
    g.drawImage(tint('rgba(70,45,10,.55)'), x - 0.5 * S, y - 0.6 * S);
    g.drawImage(logo, x, y, L, L); // the logo in its own colours
  }

  // Shine: a soft hot spot top left and a glossy diagonal streak
  g.save();
  g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.clip();
  g.globalCompositeOperation = 'screen';
  const spot = g.createRadialGradient(c - R * 0.42, c - R * 0.48, 0, c - R * 0.42, c - R * 0.48, R * 0.75);
  spot.addColorStop(0, 'rgba(255,255,255,.75)'); spot.addColorStop(0.35, 'rgba(255,250,225,.25)'); spot.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = spot; g.fillRect(0, 0, W, W);
  g.translate(c, c); g.rotate(-Math.PI / 4);
  const streak = g.createLinearGradient(0, -R * 0.42, 0, -R * 0.12);
  streak.addColorStop(0, 'rgba(255,255,255,0)'); streak.addColorStop(0.5, 'rgba(255,255,255,.38)'); streak.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = streak; g.fillRect(-R, -R * 0.42, 2 * R, R * 0.3);
  g.restore();

  // A darker lower right, so the disc reads as a raised metal piece
  g.save();
  g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.clip();
  g.globalCompositeOperation = 'multiply';
  const shade = g.createRadialGradient(c - R * 0.3, c - R * 0.3, R * 0.6, c, c, R * 1.25);
  shade.addColorStop(0, 'rgba(255,255,255,1)'); shade.addColorStop(1, 'rgba(150,110,60,1)');
  g.fillStyle = shade; g.fillRect(0, 0, W, W);
  g.restore();

  return cv.toDataURL('image/png');
}

function Seal({ size = 124 }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    const logo = new Image();
    logo.crossOrigin = 'anonymous';
    const draw = (img) => { if (live) setSrc(drawSeal(size, img)); };
    Promise.all([document.fonts.load(`600 34px "EB Garamond"`).catch(() => {}),
      new Promise(res => { logo.onload = () => res(logo); logo.onerror = () => res(null); logo.src = '/favicon-wine.svg'; })])
      .then(([, img]) => draw(img));
    return () => { live = false; };
  }, [size]);
  return <div style={{ width: size, height: size, flex: 'none' }}>{src && <img src={src} alt="" width={size} height={size} style={{ display: 'block' }} />}</div>;
}

// The handwritten signature (signatures table) sits on the line, slightly over it, as ink would.
function Signature({ name, role, image }) {
  return (
    <div style={{ width: 240, textAlign: 'center' }}>
      <div style={{ height: 58, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
        {image && <img src={image} alt="" style={{ maxHeight: 66, maxWidth: 220, marginBottom: -10, position: 'relative' }} />}
      </div>
      <div style={{ borderTop: '1px solid #57534e', paddingTop: 6, fontFamily: SERIF, fontSize: 15, color: INK }}>{name || ' '}</div>
      <div style={{ fontFamily: SERIF, fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#57534e', marginTop: 1 }}>{role}</div>
    </div>
  );
}

const SHEET = { width: 1122, height: 793, position: 'relative', overflow: 'hidden', background: '#fdfbf6', color: INK, fontFamily: SERIF };

export default function CertificateTemplate({ certificate, settings, onDownload, signatures }) {
  const faceRef = useRef(null);
  const recordRef = useRef(null);
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [signed, setSigned] = useState(signatures || {}); // { director, teacher } images

  const program = PROGRAM_DETAILS[certificate.program_id] || { name: PROGRAMS[certificate.program_id]?.name || certificate.program_id, arabic: '' };
  const when = dates(certificate.issued_at);
  const total = Number(certificate.weighted_total);
  const distinction = total >= DISTINCTION;
  const code = certificate.verification_code;
  const verifyUrl = `${SITE}/verify?code=${encodeURIComponent(code)}`;
  const mWeight = settings?.milestone_test_weight ?? 50;
  const eWeight = settings?.final_exam_weight ?? 50;
  const passMark = settings?.pass_mark ?? 50;
  const weeks = PROGRAMS[certificate.program_id]?.duration?.weeks;
  const teacher = certificate.teacher_name || '';

  useEffect(() => {
    if (signatures || !certificate.id) return undefined;
    let live = true;
    supabase.rpc('certificate_signatures', { p_certificate: certificate.id })
      .then(({ data }) => { if (live && data?.[0]) setSigned(data[0]); });
    return () => { live = false; };
  }, [certificate.id, signatures]);

  useEffect(() => {
    QRCode.toDataURL(verifyUrl, { margin: 0, width: 220, errorCorrectionLevel: 'M', color: { dark: '#1c1917', light: '#fdfbf6' } })
      .then(setQr).catch(() => setQr(''));
  }, [verifyUrl]);

  const handleDownload = async () => {
    if (!faceRef.current || !recordRef.current) return;
    if (onDownload) { onDownload([faceRef.current, recordRef.current], certificate); return; }
    setBusy(true);
    try {
      await document.fonts?.ready;
      const html2canvas = (await import('html2canvas-pro')).default;
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const w = pdf.internal.pageSize.getWidth();
      const h = pdf.internal.pageSize.getHeight();
      const pages = [faceRef.current, recordRef.current];
      for (let i = 0; i < pages.length; i += 1) {
        const canvas = await html2canvas(pages[i], { scale: 2, useCORS: true, backgroundColor: '#fdfbf6' });
        if (i) pdf.addPage('a4', 'landscape');
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, h, undefined, 'FAST');
      }
      pdf.save(`Certificate-${certificate.program_id.toUpperCase()}-${certificate.student_name.replace(/\s+/g, '_')}.pdf`);
    } finally { setBusy(false); }
  };

  const footer = (
    <div style={{ position: 'absolute', left: 50, right: 50, bottom: 40, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', fontFamily: SANS, fontSize: 9.5, letterSpacing: '0.04em', color: '#78716c' }}>
      <span>Certificate No. {code}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        Verify at tftmadrasah.nz/verify
        {qr && <img src={qr} alt={`QR code: ${verifyUrl}`} style={{ width: 52, height: 52 }} />}
      </span>
    </div>
  );

  return (
    <div>
      <div className="space-y-6">
        {/* Page 1: certificate */}
        <div ref={faceRef} style={SHEET}>
          <Frame />
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
            <div dir="rtl" style={{ marginTop: 56, fontFamily: ARABIC, fontSize: 24, color: ACCENT }}>بسم الله الرحمن الرحيم</div>
            <div style={{ marginTop: 12, fontSize: 36, fontWeight: 500, letterSpacing: '0.16em', textTransform: 'uppercase', color: WINE }}>The FastTrack Madrasah</div>
            <div style={{ marginTop: 4, fontSize: 14, letterSpacing: '0.32em', textTransform: 'uppercase', color: '#57534e' }}>New Zealand</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginTop: 14 }}>
              <span style={{ width: 110, height: 1, background: `linear-gradient(to right, transparent, ${GOLD})` }} />
              <span style={{ width: 6, height: 6, background: GOLD, transform: 'rotate(45deg)' }} />
              <span dir="rtl" style={{ fontFamily: ARABIC, fontSize: 22, color: ACCENT }}>شهادة إتمام</span>
              <span style={{ width: 6, height: 6, background: GOLD, transform: 'rotate(45deg)' }} />
              <span style={{ width: 110, height: 1, background: `linear-gradient(to left, transparent, ${GOLD})` }} />
            </div>
            <div style={{ marginTop: 10, fontSize: 19, fontStyle: 'italic', color: '#44403c' }}>hereby certifies that</div>
            <div style={{ margin: '6px 0 6px', fontSize: 44, fontWeight: 500, letterSpacing: '0.02em' }}>{certificate.student_name}</div>
            <div style={{ fontSize: 19, lineHeight: 1.5, maxWidth: 720, color: '#292524' }}>
              having completed the course of study and passed its examinations<br />is awarded this Certificate in the
              <span style={{ display: 'block', margin: '6px 0 0', fontSize: 26, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: WINE }}>{program.name}</span>
              {program.arabic && <span dir="rtl" style={{ display: 'block', fontFamily: ARABIC, fontSize: 21, color: ACCENT, marginTop: 2 }}>{program.arabic}</span>}
            </div>
            {distinction && <div style={{ marginTop: 4, fontSize: 20, fontStyle: 'italic', color: ACCENT }}>with Distinction</div>}
            <div style={{ marginTop: 8, fontSize: 15, color: '#44403c' }}>
              Given on {when.words} &nbsp;·&nbsp; <span dir="rtl" style={{ fontFamily: ARABIC, fontSize: 16 }}>{when.hijri}</span>
            </div>
          </div>
          <div style={{ position: 'absolute', left: 110, right: 110, bottom: 84, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <Signature name="Dr Abdulquadri Alaka" role="Director" image={signed.director} />
            <Seal />
            <Signature name={teacher} role="Instructor" image={signed.teacher} />
          </div>
          {footer}
        </div>

        {/* Page 2: academic record */}
        <div ref={recordRef} style={SHEET}>
          <Frame />
          <div style={{ position: 'absolute', inset: '70px 90px' }}>
            <div style={{ fontSize: 28, fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: WINE, textAlign: 'center' }}>Academic Record</div>
            <div style={{ margin: '4px 0 26px', fontSize: 14, letterSpacing: '0.3em', textTransform: 'uppercase', color: '#57534e', textAlign: 'center' }}>The FastTrack Madrasah · New Zealand</div>
            <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr 200px 1fr', gap: '8px 18px', fontSize: 16 }}>
              {[
                ['Student', certificate.student_name], ['Certificate No.', code],
                ['Program', program.name], ['Duration', weeks ? `${weeks} weeks` : '–'],
                ['Instructor', teacher || '–'], ['Date of award', when.short],
              ].map(([k, v]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <div style={{ color: '#78716c', fontSize: 13, letterSpacing: '0.08em', textTransform: 'uppercase', paddingTop: 3 }}>{k}</div>
                  <div>{v}</div>
                </div>
              ))}
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 26, fontSize: 16 }}>
              <thead>
                <tr style={{ fontSize: 12, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#78716c' }}>
                  <th style={{ textAlign: 'left', fontWeight: 500, borderBottom: '1px solid #57534e', padding: '6px 8px' }}>Assessment</th>
                  <th style={{ textAlign: 'left', fontWeight: 500, borderBottom: '1px solid #57534e', padding: '6px 8px' }}>Weight</th>
                  <th style={{ textAlign: 'right', fontWeight: 500, borderBottom: '1px solid #57534e', padding: '6px 8px' }}>Score</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['Milestone examinations (average)', `${mWeight}%`, pct(certificate.milestone_average)],
                  ['Final examination', `${eWeight}%`, pct(certificate.final_exam_score)],
                ].map(([a, wt, s]) => (
                  <tr key={a}>
                    <td style={{ padding: '9px 8px', borderBottom: '0.75px solid #d6d3d1' }}>{a}</td>
                    <td style={{ padding: '9px 8px', borderBottom: '0.75px solid #d6d3d1' }}>{wt}</td>
                    <td style={{ padding: '9px 8px', borderBottom: '0.75px solid #d6d3d1', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{s}</td>
                  </tr>
                ))}
                <tr style={{ fontWeight: 600, color: WINE }}>
                  <td style={{ padding: '9px 8px', borderTop: '1px solid #57534e' }}>Overall result</td>
                  <td style={{ padding: '9px 8px', borderTop: '1px solid #57534e' }} />
                  <td style={{ padding: '9px 8px', borderTop: '1px solid #57534e', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{pct(total)}</td>
                </tr>
              </tbody>
            </table>
            <p style={{ marginTop: 18, fontSize: 16 }}>
              Result: <b style={{ fontWeight: 600, color: WINE }}>{distinction ? 'Pass with Distinction' : 'Pass'}</b>
              &nbsp; <span style={{ color: '#78716c', fontSize: 14 }}>(pass mark {passMark}%; Distinction from {DISTINCTION}%)</span>
            </p>
          </div>
          <div style={{ position: 'absolute', left: 90, right: 90, bottom: 58, fontFamily: SANS, fontSize: 10, color: '#78716c' }}>
            This record accompanies certificate {code}. Weights and pass mark are those set for the program.
          </div>
          {footer}
        </div>
      </div>

      <div className="mt-4 flex justify-center">
        <button onClick={handleDownload} disabled={busy}
          className="inline-flex items-center rounded-lg bg-wine-600 px-6 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-wine-700 disabled:opacity-60">
          <Download className="mr-2 h-4 w-4" />
          {busy ? 'Preparing PDF…' : 'Download certificate and academic record (PDF)'}
        </button>
      </div>
    </div>
  );
}
