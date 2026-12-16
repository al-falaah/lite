// Lips seen from the front (ف ب م و), ported from handover/makharij-prototype.html.
// Geometry, colours and wording are the prototype's.
import { el } from './sideView';
import { FCAP } from './pose';

const skin = '#f3d6c1', skinS = '#d9b79e', ivory = '#fffaf0', hi = '#7a2e39';

export function createFrontView(FV) {
  FV.replaceChildren();
  const defs = el('defs', {}, FV);
  el('rect', { x: 10, y: 10, width: 340, height: 290, rx: 22, fill: skin, stroke: skinS }, FV);
  const fMouth = el('ellipse', { cx: 180, cy: 150, fill: '#5a1f2a' }, FV);
  const fClipE = el('ellipse', { cx: 180, cy: 150 }, el('clipPath', { id: 'mkx-mclip' }, defs));
  const fTeeth = el('g', { 'clip-path': 'url(#mkx-mclip)' }, FV);
  const fTeethG = el('g', {}, fTeeth);
  for (let i = -5; i < 5; i++) el('rect', { x: 180 + i * 22 + 1, y: 0, width: 20, height: 30, rx: 4, fill: ivory, stroke: '#cdbfa5' }, fTeethG);
  const fUp = el('path', { fill: '#d98080', stroke: '#b8636a', 'stroke-width': 1.5 }, FV);
  const fLow = el('path', { fill: '#d98080', stroke: '#b8636a', 'stroke-width': 1.5 }, FV);
  // و: the rounded lips as drawn in at-Tajwīd al-Muṣawwar p. 120 (a round pucker with folds, a small dark opening).
  const flat = [fMouth, fTeeth, fUp, fLow];
  const pucker = el('g', { opacity: 0 }, FV);
  el('ellipse', { cx: 180, cy: 150, rx: 80, ry: 70, fill: '#d98080', stroke: '#b8636a', 'stroke-width': 1.5 }, pucker);
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
    el('path', { d: `M${180 + 30 * c} ${150 + 22 * s} Q${180 + 52 * c + 6 * s} ${150 + 44 * s - 6 * c} ${180 + 72 * c} ${150 + 62 * s}`, fill: 'none', stroke: '#b8636a', 'stroke-width': 1.6, opacity: 0.55 }, pucker);
  }
  el('ellipse', { cx: 180, cy: 150, rx: 22, ry: 12, fill: '#5a1f2a' }, pucker);
  const fGlow = el('ellipse', { fill: 'none', stroke: hi, 'stroke-width': 3, opacity: 0 }, FV);
  const fCap = el('text', { x: 180, y: 285, 'text-anchor': 'middle', 'font-family': 'Inter, sans-serif', 'font-size': 15, fill: '#4a3d36' }, FV);
  let labels = true;

  function draw(p, letter) {
    if (!letter || !letter.front) return;
    const r = p.round, c = p.close, f = p.lipF, open = Math.max(0, Math.min(1, (p.jaw + 2) / 16));
    const W = 220 - 125 * r;
    let H = (10 + 40 * open) * (1 - c);
    if (f > 0) H = H * (1 - f) + 26 * f;
    const top = 150 - H / 2, bot = 150 + H / 2, L = 180 - W / 2 - 22, R = 180 + W / 2 + 22, th = 34 + 12 * r;
    for (const e of [fMouth, fClipE]) { e.setAttribute('rx', W / 2); e.setAttribute('ry', Math.max(H / 2, 0.1)); }
    fTeethG.setAttribute('transform', `translate(0 ${top - 12})`);
    fUp.setAttribute('d', `M${L} 150 Q${180 - W / 4} ${2 * (top - th) - 150} 180 ${top - th + 8} Q${180 + W / 4} ${2 * (top - th) - 150} ${R} 150 Q180 ${2 * top - 150} ${L} 150 Z`);
    const lb = bot - (bot - top - 16) * f;
    fLow.setAttribute('d', `M${L + 4} 151 Q180 ${2 * lb - 150} ${R - 4} 151 Q180 ${2 * (lb + th) - 150} ${L + 4} 151 Z`);
    flat.forEach((e) => e.setAttribute('opacity', (1 - r).toFixed(3)));
    if (r > 0.5) fTeeth.setAttribute('opacity', 0);
    pucker.setAttribute('opacity', r.toFixed(3));
    fGlow.setAttribute('cx', 180);
    fGlow.setAttribute('cy', letter.id === 'fa' ? lb : 150);
    fGlow.setAttribute('rx', letter.id === 'waw' ? 32 : W * 0.42);
    fGlow.setAttribute('ry', letter.id === 'waw' ? 21 : 6);
    fGlow.setAttribute('opacity', p.glow.toFixed(3));
    fCap.textContent = FCAP[letter.id] || '';
    fCap.setAttribute('opacity', labels ? p.glow.toFixed(3) : 0);
  }

  return { setLetter() {}, draw, showLabels(on) { labels = on; } };
}
