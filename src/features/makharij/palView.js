// Roof of the mouth (from below) and tongue (from above), ported from handover/makharij-prototype.html.
// Geometry, colours and stacking order are the prototype's. SVG ids carry an "mkx-" prefix.
import { PAL_LABELS } from './pose';
import { el } from './sideView';

const tongueC = '#dc6a70', tongueS = '#a9424c', wine = '#7a2e39';
const gumC = '#eda5ae', palC = '#f3bcc3', rugaC = '#e391a0', softC = '#e994a1', toothS = '#c9b99c', press = wine, touch = '#e8b45a';

export function createPalView(PV) {
  PV.replaceChildren();
  const PD = el('defs', {}, PV);
  const tg = el('linearGradient', { id: 'mkx-tooth', x1: 0, y1: 0, x2: 0, y2: 1 }, PD);
  el('stop', { offset: 0, 'stop-color': '#ffffff' }, tg);
  el('stop', { offset: 1, 'stop-color': '#f3ead8' }, tg);

  /* arch: front teeth at the top */
  const A = { cx: 180, y0: 40, a: 104, b: 250, tmax: 1.38 };
  const archAt = (th, side) => [A.cx + side * A.a * Math.sin(th), A.y0 + A.b * (1 - Math.cos(th))];
  const half = [];
  { let L = 0, prev = archAt(0, 1); for (let i = 0; i <= 400; i++) { const th = A.tmax * i / 400, p = archAt(th, 1); L += Math.hypot(p[0] - prev[0], p[1] - prev[1]); half.push({ th, L }); prev = p; } }
  const LEN = half.at(-1).L;
  const thAt = (l) => { for (const h of half) if (h.L >= l) return h.th; return A.tmax; };
  /* mesiodistal widths and kinds, centre to back */
  const KINDS = [['inc', 17, 9], ['inc', 14, 9], ['can', 15, 13], ['pre', 14, 15], ['pre', 13, 15], ['mol', 20, 19], ['mol', 19, 19], ['mol', 17, 18]];
  const scale = (LEN - 8) / KINDS.reduce((s, k) => s + k[1] + 1.5, 0);
  const TEETH = [];
  for (const side of [-1, 1]) {
    let l = 1;
    KINDS.forEach(([kind, w, d], i) => {
      const W = w * scale, mid = l + W / 2; l += W + 1.5 * scale;
      const th = thAt(mid), [x, y] = archAt(th, side);
      const t2 = archAt(Math.min(A.tmax, th + 0.01), side), ang = Math.atan2(t2[1] - y, t2[0] - x) * 180 / Math.PI;
      TEETH.push({ side, i, kind, x, y, ang, w: W, d: d * scale * 0.95, th });
    });
  }
  const inner = (th, side, dist) => { const [x, y] = archAt(th, side); const dx = A.cx - x, dy = (A.y0 + 60) - y, n = Math.hypot(dx, dy) || 1; return [x + dx / n * dist, y + dy / n * dist]; };
  const pathOf = (pts) => 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');
  const ths = Array.from({ length: 60 }, (_, i) => A.tmax * i / 59);

  /* gums: a thick band along the arch */
  const gumLine = [...ths.slice().reverse().map((t) => archAt(t, -1)), ...ths.map((t) => archAt(t, 1))];
  el('path', { d: pathOf(gumLine), fill: 'none', stroke: gumC, 'stroke-width': 34, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, PV);
  /* hard palate inside the arch */
  const palIn = [...ths.slice().reverse().map((t) => inner(t, -1, 16)), ...ths.map((t) => inner(t, 1, 16))];
  const backY = archAt(A.tmax, 1)[1] + 14;
  el('path', { d: pathOf(palIn) + ` L${palIn.at(-1)[0]} ${backY} L${palIn[0][0]} ${backY} Z`, fill: palC }, PV);
  /* soft palate and uvula */
  el('path', { d: `M${palIn[0][0]} ${backY} L${palIn.at(-1)[0]} ${backY} C${palIn.at(-1)[0]} ${backY + 30} 220 ${backY + 38} 196 ${backY + 40} C190 ${backY + 40} 188 ${backY + 58} 180 ${backY + 60} C172 ${backY + 58} 170 ${backY + 40} 164 ${backY + 40} C140 ${backY + 38} ${palIn[0][0]} ${backY + 30} ${palIn[0][0]} ${backY} Z`, fill: softC, stroke: '#d97e8d', 'stroke-width': 1 }, PV);
  /* midline and rugae */
  el('line', { x1: 180, y1: A.y0 + 34, x2: 180, y2: backY - 4, stroke: rugaC, 'stroke-width': 1.5, 'stroke-dasharray': '3 4' }, PV);
  el('ellipse', { cx: 180, cy: A.y0 + 26, rx: 6, ry: 8, fill: rugaC, opacity: 0.8 }, PV);
  [[44, 26], [58, 34], [72, 38], [86, 34]].forEach(([dy, w]) => { for (const s of [-1, 1]) el('path', { d: `M${180 + s * 6} ${A.y0 + dy} q${s * w * 0.4} -7 ${s * w * 0.6} 2 t${s * w * 0.4} 4`, fill: 'none', stroke: rugaC, 'stroke-width': 3, 'stroke-linecap': 'round' }, PV); });
  /* teeth */
  const toothPath = (t) => {
    const w = t.w, d = t.d, g = el('g', { transform: `translate(${t.x} ${t.y}) rotate(${t.ang})` }, PV);
    const r = t.kind === 'inc' ? 3 : t.kind === 'can' ? 6 : 5;
    el('rect', { x: -w / 2, y: -d / 2, width: w, height: d, rx: r, fill: 'url(#mkx-tooth)', stroke: toothS, 'stroke-width': 1 }, g);
    if (t.kind === 'pre') el('line', { x1: -w / 2 + 3, y1: 0, x2: w / 2 - 3, y2: 0, stroke: toothS, 'stroke-width': 1 }, g);
    if (t.kind === 'mol') el('path', { d: `M${-w / 2 + 3} ${-1} L${w / 2 - 3} 1 M-1 ${-d / 2 + 3} L1 ${d / 2 - 3}`, stroke: toothS, 'stroke-width': 1, fill: 'none' }, g);
    if (t.kind === 'can') el('circle', { cx: 0, cy: 0, r: 1.6, fill: toothS }, g);
    return g;
  };
  TEETH.forEach(toothPath);

  /* tongue from above (tip at the top, same way round as the palate).
     Shape follows at-Tajwīd al-Muṣawwar p. 108 (owner approved, 2026-12-15): a broad rounded front,
     side edges that widen gently toward the back. The prototype drew a narrower oval. */
  const TY = 340;
  // Half-widths from the midline: tip ends at TY+60, the side edge runs to TY+262.
  const tipSeg = `M114 ${TY + 60} C116 ${TY + 28} 140 ${TY + 8} 180 ${TY + 8} C220 ${TY + 8} 244 ${TY + 28} 246 ${TY + 60}`;
  const sideSeg = (sx) => `M${180 + sx * 66} ${TY + 60} C${180 + sx * 72} ${TY + 130} ${180 + sx * 86} ${TY + 200} ${180 + sx * 90} ${TY + 262}`;
  const TP = `M180 ${TY + 8} C220 ${TY + 8} 244 ${TY + 28} 246 ${TY + 60} C252 ${TY + 130} 266 ${TY + 200} 270 ${TY + 262} Q270 ${TY + 286} 244 ${TY + 288} L116 ${TY + 288} Q90 ${TY + 286} 90 ${TY + 262} C94 ${TY + 200} 108 ${TY + 130} 114 ${TY + 60} C116 ${TY + 28} 140 ${TY + 8} 180 ${TY + 8} Z`;
  el('path', { d: TP, fill: 'black' }, el('clipPath', { id: 'mkx-ttop' }, PD));
  el('path', { d: TP, fill: tongueC, stroke: tongueS, 'stroke-width': 1.5 }, PV);
  el('path', { d: `M180 ${TY + 40} C182 ${TY + 120} 178 ${TY + 200} 180 ${TY + 270}`, fill: 'none', stroke: tongueS, 'stroke-width': 1.5, opacity: 0.6 }, PV);
  { let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 70; i++) { const y = TY + 40 + rnd() * 220, hw = (y < TY + 100 ? (y - TY) * 0.75 : 62) - 8, x = 180 + (rnd() * 2 - 1) * hw; el('circle', { cx: x, cy: y, r: 1.3, fill: '#f5adb1', opacity: 0.75 }, PV); } }

  /* captions and sides: the palate is seen from below, the tongue from above, so right and left swap */
  const CAP = el('g', { 'font-family': 'Hanken Grotesk, sans-serif', 'font-size': 12, fill: '#8a7a70' }, PV);
  const cap = (x, y, s, anchor) => { const t = el('text', { x, y, 'text-anchor': anchor || 'middle' }, CAP); t.textContent = s; };
  cap(180, backY + 78, 'Roof of the mouth, seen from below'); cap(180, TY + 312, 'Tongue, seen from above');
  cap(32, A.y0 + 150, 'Right', 'middle'); cap(328, A.y0 + 150, 'Left', 'middle'); cap(290, TY + 150, 'Right', 'middle'); cap(70, TY + 150, 'Left', 'middle');

  /* contact zones */
  const Z = el('g', {}, PV);
  const band = (side, from, to, colour, w) => {
    const t0 = TEETH.find((t) => t.side === side && t.i === from).th, t1 = TEETH.find((t) => t.side === side && t.i === to).th;
    const pts = Array.from({ length: 20 }, (_, k) => inner(t0 + (t1 - t0) * k / 19, side, 17));
    return el('path', { d: pathOf(pts), fill: 'none', stroke: colour, 'stroke-width': w, 'stroke-linecap': 'round', opacity: 0.85 });
  };
  // Zones on the tongue are drawn along its outline and clipped to it, so they sit on the edge itself.
  const edge = (sx, colour) => el('path', { d: sideSeg(sx), fill: 'none', stroke: colour, 'stroke-width': 28, 'stroke-linecap': 'butt', opacity: 0.9, 'clip-path': 'url(#mkx-ttop)' });
  const grp = (...els) => { const g = el('g', { opacity: 0 }, Z); els.forEach((e) => g.appendChild(e)); return g; };
  /* palate side -1 = viewer's left = the person's RIGHT; tongue: person's right = viewer's right (sx=+1) */
  const front = () => {
    const t2 = TEETH.find((t) => t.side === 1 && t.i === 2).th;
    const pts = [...Array.from({ length: 12 }, (_, k) => inner(t2 * (1 - k / 11), -1, 12)), ...Array.from({ length: 12 }, (_, k) => inner(t2 * k / 11, 1, 12))];
    return el('path', { d: pathOf(pts), fill: 'none', stroke: touch, 'stroke-width': 16, 'stroke-linecap': 'round', opacity: 0.9 });
  };
  const tipArc = () => el('path', { d: tipSeg, fill: 'none', stroke: touch, 'stroke-width': 40, 'stroke-linecap': 'butt', opacity: 0.95, 'clip-path': 'url(#mkx-ttop)' });
  const dadSide = (ps, sx) => [band(ps, 3, 7, press, 16), edge(sx, press)];
  const ZONES = {
    dad: { R: grp(front(), tipArc(), ...dadSide(-1, 1)), L: grp(front(), tipArc(), ...dadSide(1, -1)), B: grp(front(), tipArc(), ...dadSide(-1, 1), ...dadSide(1, -1)) },
    dal: { _: grp(band(-1, 0, 1, press, 14), band(1, 0, 1, press, 14), el('ellipse', { cx: 180, cy: TY + 22, rx: 24, ry: 12, fill: press, opacity: 0.85 })) },
    qaf: { _: grp(el('rect', { x: 120, y: backY + 6, width: 120, height: 22, rx: 11, fill: press, opacity: 0.85 }), el('ellipse', { cx: 180, cy: TY + 258, rx: 52, ry: 20, fill: press, opacity: 0.85 })) },
  };
  let dadOpt = 'B';
  const PL = el('g', { 'font-family': 'Hanken Grotesk, sans-serif', 'font-size': 14, 'font-weight': 600, fill: '#4a3d36', 'text-anchor': 'middle' }, PV);
  const pt = (x, y, s) => { const t = el('text', { x, y }, PL); t.textContent = s; };
  const zoneKey = el('g', { opacity: 0, 'font-family': 'Hanken Grotesk, sans-serif', 'font-size': 12, fill: '#4a3d36' }, PV);
  el('rect', { x: 10, y: TY + 330, width: 12, height: 12, rx: 3, fill: press }, zoneKey);
  el('text', { x: 28, y: TY + 340 }, zoneKey).textContent = 'Press and lean';
  el('rect', { x: 140, y: TY + 330, width: 12, height: 12, rx: 3, fill: touch }, zoneKey);
  el('text', { x: 158, y: TY + 340 }, zoneKey).textContent = 'Touch, no pressure';

  // ض's tongue label sits outside the tongue with a pointer to the lit side edge
  // (owner approved, 2026-12-15): on the right for Both and Right, on the left for Left.
  const TL = el('g', {}, PL);
  const tongueLabel = () => {
    TL.replaceChildren();
    if (letterId !== 'dad') return;
    const sx = dadOpt === 'L' ? -1 : 1, x = 180 + sx * 134;
    el('line', { x1: x - sx * 14, y1: TY + 216, x2: 180 + sx * 80, y2: TY + 238, stroke: '#4a3d36', 'stroke-width': 1 }, TL);
    el('circle', { cx: 180 + sx * 80, cy: TY + 238, r: 3, fill: '#4a3d36' }, TL);
    for (const [dy, s] of [[192, 'Side edge'], [208, 'of the tongue']]) el('text', { x, y: TY + dy, 'font-size': 13 }, TL).textContent = s;
  };
  let letterId = null;

  function setLetter(id) {
    letterId = id;
    PL.replaceChildren(TL);
    PAL_LABELS[id].filter(([, , s]) => !(id === 'dad' && s === 'Side edge of the tongue')).forEach(([x, y, s]) => pt(x, y, s));
    tongueLabel();
  }

  function draw(p, letter) {
    for (const k in ZONES) for (const v in ZONES[k]) ZONES[k][v].setAttribute('opacity', k === letter.zones && (v === '_' || v === dadOpt) ? p.glow.toFixed(3) : 0);
    zoneKey.setAttribute('opacity', letter.zones === 'dad' ? p.glow.toFixed(3) : 0);
    PL.setAttribute('opacity', p.glow.toFixed(3)); // rule 8: labels only at contact (the prototype showed these at rest)
  }

  const showLabels = (on) => { PL.style.display = on ? '' : 'none'; };
  const setDadOption = (o) => { dadOpt = o; tongueLabel(); };

  return { setLetter, draw, showLabels, setDadOption };
}
