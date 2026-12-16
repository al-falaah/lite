// Roof of the mouth (from below) and tongue (from above), ported from handover/makharij-prototype.html.
// Geometry, colours and stacking order are the prototype's. SVG ids carry an "mkx-" prefix.
import { PAL_LABELS } from './pose';
import { el } from './sideView';
import { smooth } from './pose';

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
     Outline measured from at-Tajwīd al-Muṣawwar p. 108 (owner approved, 2026-12-15): a rounded tip that
     widens steadily, then side edges that run almost parallel; narrower than the palate, as in the book.
     The back fades out, because the tongue carries on toward the throat.
     Points are [half-width from the midline, depth below TY], tip to back. */
  const TY = 340;
  const RIGHT = [[22.7, 31.4], [40.9, 35.5], [65.9, 53.6], [77.3, 71.8], [85, 90], [89.5, 108.2], [94.5, 144.5], [98.2, 199], [100, 212.7], [101, 240], [101, 272], [80, 280]];
  const outline = [[180, TY + 30], ...RIGHT.map(([w, y]) => [180 + w, TY + y]), [180, TY + 282], ...RIGHT.slice().reverse().map(([w, y]) => [180 - w, TY + y])];
  const TP = smooth(outline);
  const DADNA = TY + 71.8, AQSA = TY + 212.7; // أدنى الحافة and أقصى الحافة: where the side edge starts and ends
  el('path', { d: TP, fill: 'black' }, el('clipPath', { id: 'mkx-ttop' }, PD));
  el('rect', { x: 0, y: TY, width: 360, height: DADNA - TY }, el('clipPath', { id: 'mkx-tfront' }, PD));
  el('rect', { x: 0, y: TY, width: 360, height: 52 }, el('clipPath', { id: 'mkx-ttip' }, PD)); // د: the tip only
  el('rect', { x: 0, y: DADNA, width: 360, height: AQSA - DADNA }, el('clipPath', { id: 'mkx-tsides' }, PD));
  const fadeG = el('linearGradient', { id: 'mkx-tfadeg', x1: 0, y1: TY + 228, x2: 0, y2: TY + 270, gradientUnits: 'userSpaceOnUse' }, PD);
  el('stop', { offset: 0, 'stop-color': '#fff' }, fadeG);
  el('stop', { offset: 1, 'stop-color': '#000' }, fadeG);
  el('rect', { x: 0, y: TY, width: 360, height: 300, fill: 'url(#mkx-tfadeg)' }, el('mask', { id: 'mkx-tfade', maskUnits: 'userSpaceOnUse', x: 0, y: TY, width: 360, height: 300 }, PD));
  const TG = el('g', { mask: 'url(#mkx-tfade)' }, PV);
  el('path', { d: TP, fill: tongueC, stroke: tongueS, 'stroke-width': 1.5 }, TG);
  el('path', { d: `M180 ${TY + 56} C182 ${TY + 120} 178 ${TY + 190} 180 ${TY + 262}`, fill: 'none', stroke: tongueS, 'stroke-width': 1.5, opacity: 0.6 }, TG);
  { let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 80; i++) { const y = TY + 42 + rnd() * 200, hw = Math.min((y - TY - 30) * 1.4, 86) - 8, x = 180 + (rnd() * 2 - 1) * hw; el('circle', { cx: x, cy: y, r: 1.3, fill: '#f5adb1', opacity: 0.75 }, TG); } }

  /* captions and sides: the palate is seen from below, the tongue from above, so right and left swap */
  const CAP = el('g', { 'font-family': 'Hanken Grotesk, sans-serif', 'font-size': 12, fill: '#8a7a70' }, PV);
  const cap = (x, y, s, anchor) => { const t = el('text', { x, y, 'text-anchor': anchor || 'middle' }, CAP); t.textContent = s; };
  cap(180, backY + 78, 'Roof of the mouth, seen from below'); cap(180, TY + 312, 'Tongue, seen from above');
  cap(32, A.y0 + 150, 'Right', 'middle'); cap(328, A.y0 + 150, 'Left', 'middle'); cap(306, TY + 150, 'Right', 'middle'); cap(54, TY + 150, 'Left', 'middle');

  /* contact zones */
  const Z = el('g', {}, PV);
  const band = (side, from, to, colour, w) => {
    const t0 = TEETH.find((t) => t.side === side && t.i === from).th, t1 = TEETH.find((t) => t.side === side && t.i === to).th;
    const pts = Array.from({ length: 20 }, (_, k) => inner(t0 + (t1 - t0) * k / 19, side, 17));
    return el('path', { d: pathOf(pts), fill: 'none', stroke: colour, 'stroke-width': w, 'stroke-linecap': 'round', opacity: 0.85 });
  };
  // Zones on the tongue: its own outline, stroked thick and clipped to the tongue, so each zone lies on the
  // edge itself. The front cap runs to أدنى الحافة; the side bands run from there to أقصى الحافة.
  const onEdge = (colour, width, part, opacity) => {
    const g = el('g', { 'clip-path': 'url(#mkx-ttop)' });
    el('path', { d: TP, fill: 'none', stroke: colour, 'stroke-width': width, opacity, 'clip-path': `url(#${part})` }, el('g', {}, g));
    return g;
  };
  const grp = (...els) => { const g = el('g', { opacity: 0 }, Z); els.forEach((e) => g.appendChild(e)); return g; };
  /* palate side -1 = viewer's left = the person's RIGHT; tongue: person's right = viewer's right (sx=+1) */
  const front = () => {
    const t2 = TEETH.find((t) => t.side === 1 && t.i === 2).th;
    const pts = [...Array.from({ length: 12 }, (_, k) => inner(t2 * (1 - k / 11), -1, 12)), ...Array.from({ length: 12 }, (_, k) => inner(t2 * k / 11, 1, 12))];
    return el('path', { d: pathOf(pts), fill: 'none', stroke: touch, 'stroke-width': 16, 'stroke-linecap': 'round', opacity: 0.9 });
  };
  // ض is shown from both sides only (owner, 2026-12-15); the page notes that one side alone is also correct.
  const ZONES = {
    dad: { _: grp(front(), onEdge(touch, 50, 'mkx-tfront', 0.95), band(-1, 3, 7, press, 16), band(1, 3, 7, press, 16), onEdge(press, 40, 'mkx-tsides', 0.9)) },
    // د: the tip of the tongue, on its outline like ض's zones (the prototype's ellipse sat above the redrawn tip).
    dal: { _: grp(band(-1, 0, 1, press, 14), band(1, 0, 1, press, 14), onEdge(press, 40, 'mkx-ttip', 0.9)) },
    // ق: أقصى اللسان, just in front of the fade (the prototype's ellipse sat in the faded part).
    qaf: { _: grp(el('rect', { x: 120, y: backY + 6, width: 120, height: 22, rx: 11, fill: press, opacity: 0.85 }), el('ellipse', { cx: 180, cy: AQSA + 8, rx: 60, ry: 16, fill: press, opacity: 0.85 })) },
    // ك (p. 102): where the soft palate meets the bony palate, and the back of the tongue a little forward of ق.
    kaf: { _: grp(el('rect', { x: 120, y: backY - 11, width: 120, height: 22, rx: 11, fill: press, opacity: 0.85 }), el('ellipse', { cx: 180, cy: AQSA - 24, rx: 62, ry: 16, fill: press, opacity: 0.85 })) },
    // ج ش ي (pp. 103–106): the middle of the palate and the middle of the tongue.
    // ل (pp. 109–110): the gums of the front teeth, to the canines, and the front of the tongue's edge
    // from أدنى الحافة round the tip.
    lam: { _: grp(band(-1, 0, 2, press, 16), band(1, 0, 2, press, 16), onEdge(press, 50, 'mkx-tfront', 0.9)) },
    // ظ ذ ث (p. 118): the edges of the upper front teeth, and the tip of the tongue.
    edge: { _: grp(el('path', { d: pathOf([...Array.from({ length: 8 }, (_, k) => archAt(TEETH.find((t) => t.side === 1 && t.i === 1).th * (1 - k / 7), -1)), ...Array.from({ length: 8 }, (_, k) => archAt(TEETH.find((t) => t.side === 1 && t.i === 1).th * k / 7, 1))]), fill: 'none', stroke: press, 'stroke-width': 12, 'stroke-linecap': 'round', opacity: 0.85 }), onEdge(press, 40, 'mkx-ttip', 0.9)) },
    mid: { _: grp(el('ellipse', { cx: 180, cy: 184, rx: 40, ry: 30, fill: press, opacity: 0.85 }), el('ellipse', { cx: 180, cy: TY + 125, rx: 44, ry: 34, fill: press, opacity: 0.85 })) },
  };
  const PL = el('g', { 'font-family': 'Hanken Grotesk, sans-serif', 'font-size': 14, 'font-weight': 600, fill: '#4a3d36', 'text-anchor': 'middle' }, PV);
  const pt = (x, y, s) => { const t = el('text', { x, y }, PL); t.textContent = s; };
  const zoneKey = el('g', { opacity: 0, 'font-family': 'Hanken Grotesk, sans-serif', 'font-size': 12, fill: '#4a3d36' }, PV);
  el('rect', { x: 10, y: TY + 330, width: 12, height: 12, rx: 3, fill: press }, zoneKey);
  el('text', { x: 28, y: TY + 340 }, zoneKey).textContent = 'Press and lean';
  el('rect', { x: 140, y: TY + 330, width: 12, height: 12, rx: 3, fill: touch }, zoneKey);
  el('text', { x: 158, y: TY + 340 }, zoneKey).textContent = 'Touch, no pressure';

  // ض's tongue label sits outside the tongue, top right, with a pointer to the right side band
  // (owner approved, 2026-12-15).
  // د and ق use the same pattern (2026-12-16), so no tongue label sits on the tongue.
  const tongueLabel = (lines, ty, [x2, y2]) => {
    const g = el('g', {}, PL);
    el('line', { x1: 300, y1: ty + (lines.length - 1) * 16 + 10, x2, y2, stroke: '#4a3d36', 'stroke-width': 1 }, g);
    el('circle', { cx: x2, cy: y2, r: 3, fill: '#4a3d36' }, g);
    lines.forEach((t, k) => { el('text', { x: 306, y: ty + 16 * k, 'font-size': 13 }, g).textContent = t; });
  };
  const TONGUE_LABELS = {
    dad: [['Side edge', 'of the tongue'], TY + 36, [268, TY + 112]],
    dal: [['Tip of', 'the tongue'], TY + 14, [214, TY + 38]],
    qaf: [['Back of', 'the tongue'], AQSA - 30, [232, AQSA + 8]],
    kaf: [['Back of', 'the tongue'], AQSA - 34, [236, AQSA - 24]],
    lam: [['Front edges', 'and tip'], TY + 36, [262, TY + 70]],
    edge: [['Tip of', 'the tongue'], TY + 14, [214, TY + 38]],
    mid: [['Middle of', 'the tongue'], TY + 70, [218, TY + 125]],
  };

  function setLetter(id, letter) {
    PL.replaceChildren();
    (PAL_LABELS[id] || letter?.palLabels || []).filter(([, , s]) => !/tongue/.test(s)).forEach(([x, y, s]) => pt(x, y, s));
    const tl = TONGUE_LABELS[id] || TONGUE_LABELS[letter?.zones];
    if (tl) tongueLabel(...tl);
  }

  function draw(p, letter) {
    for (const k in ZONES) for (const v in ZONES[k]) ZONES[k][v].setAttribute('opacity', k === letter.zones ? p.glow.toFixed(3) : 0);
    zoneKey.setAttribute('opacity', letter.zones === 'dad' ? p.glow.toFixed(3) : 0);
    PL.setAttribute('opacity', p.glow.toFixed(3)); // rule 8: labels only at contact (the prototype showed these at rest)
  }

  const showLabels = (on) => { PL.style.display = on ? '' : 'none'; };
  return { setLetter, draw, showLabels };
}
