// The vocal folds seen from above (ء ه), after the three circles on at-Tajwīd al-Muṣawwar p. 98:
// apart (rest, and hamzah with a ḥarakah), closed together (hamzah sākin), partly open (ه).
// Colours come from the explorer's existing palette.
import { el } from './sideView';

const tissue = '#dc6a70', tissueS = '#a9424c', lining = '#e9b8c0', fold = '#fffaf0', foldS = '#cdbfa5', air = '#5a1f2a', hi = '#7a2e39';

export function createGlottisView(GV) {
  GV.replaceChildren();
  const defs = el('defs', {}, GV);
  el('circle', { cx: 180, cy: 150, r: 118 }, el('clipPath', { id: 'mkx-gclip' }, defs));
  const G = el('g', { 'clip-path': 'url(#mkx-gclip)' }, GV);
  el('circle', { cx: 180, cy: 150, r: 118, fill: tissue }, G);
  // the larynx opening: a rounded ring of lining, with the arytenoid bumps at the bottom
  el('path', { d: 'M92 120 C100 70 140 52 180 52 C220 52 260 70 268 120 C274 170 250 222 226 236 C210 246 196 238 180 236 C164 238 150 246 134 236 C110 222 86 170 92 120 Z', fill: lining, stroke: tissueS, 'stroke-width': 1.5 }, G);
  for (const x of [148, 212]) el('ellipse', { cx: x, cy: 228, rx: 20, ry: 14, fill: tissue, stroke: tissueS, 'stroke-width': 1.2 }, G);
  const gap = el('path', { fill: air }, G);          // the air between the folds
  const left = el('path', { fill: fold, stroke: foldS, 'stroke-width': 1.5 }, G);
  const right = el('path', { fill: fold, stroke: foldS, 'stroke-width': 1.5 }, G);
  el('circle', { cx: 180, cy: 150, r: 118, fill: 'none', stroke: tissueS, 'stroke-width': 2 }, GV);
  const ring = el('ellipse', { cx: 180, cy: 150, rx: 38, ry: 96, fill: 'none', stroke: hi, 'stroke-width': 3, opacity: 0 }, GV);
  const cap = el('text', { x: 180, y: 300, 'text-anchor': 'middle', 'font-family': 'Inter, sans-serif', 'font-size': 15, fill: '#4a3d36' }, GV);
  let labels = true, letter = null;

  function draw(p, l) {
    if (l) letter = l;
    if (!letter || letter.second !== 'glottis') return;
    // The folds meet at the front (top) and open toward the back (bottom).
    const half = 26 * (1 - p.glottis) + 1.5; // half the gap at the back
    const top = [180, 66], bl = [180 - half, 222], br = [180 + half, 222];
    gap.setAttribute('d', `M${top[0]} ${top[1]} L${br[0]} ${br[1]} L${bl[0]} ${bl[1]} Z`);
    left.setAttribute('d', `M${top[0] - 1} ${top[1]} L${bl[0]} ${bl[1]} L${bl[0] - 11} ${bl[1] - 3} L${top[0] - 8} ${top[1] + 8} Z`);
    right.setAttribute('d', `M${top[0] + 1} ${top[1]} L${br[0]} ${br[1]} L${br[0] + 11} ${br[1] - 3} L${top[0] + 8} ${top[1] + 8} Z`);
    ring.setAttribute('opacity', p.glow.toFixed(3));
    cap.textContent = letter.glottisCaption || '';
    cap.setAttribute('opacity', labels ? p.glow.toFixed(3) : 0);
  }

  return { setLetter(id, l) { letter = l; }, draw, showLabels(on) { labels = on; } };
}
