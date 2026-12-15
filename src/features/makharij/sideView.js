// Side view (mid-line cut of the mouth and throat), ported from handover/makharij-prototype.html.
// Geometry, colours and stacking order are the prototype's. SVG ids carry an "mkx-" prefix
// so they can't clash with other SVGs on the site.
import { BOTTOM, TEETH_ROW, SIDE_LABELS, fx, smooth } from './pose';

const NS = 'http://www.w3.org/2000/svg';
export const el = (tag, a, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in a) e.setAttribute(k, a[k]);
  if (parent) parent.appendChild(e);
  return e;
};

const skin = '#f3d6c1', skinS = '#d9b79e', cavity = '#fbe7ea', nasal = '#fbe7ea', mucosa = '#e9b8c0';
const tongueC = '#dc6a70', tongueS = '#a9424c', hi = '#7a2e39';

export function createSideView(SV) {
  SV.replaceChildren();
  const defs = el('defs', {}, SV);
  el('rect', { x: 30, y: 120, width: 364, height: 450, rx: 16 }, el('clipPath', { id: 'mkx-crop' }, defs));
  const S = el('g', { 'clip-path': 'url(#mkx-crop)' }, SV);
  const bp = el('pattern', { id: 'mkx-bone', width: 8, height: 8, patternUnits: 'userSpaceOnUse' }, defs);
  el('rect', { width: 8, height: 8, fill: '#efdfc0' }, bp);
  const f = el('filter', { id: 'mkx-blur', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
  el('feGaussianBlur', { stdDeviation: 5 }, f);

  /* head */
  el('path', { d: 'M175 38 C255 18 360 22 425 70 C470 105 482 175 474 255 C468 315 445 345 432 372 L424 560 L212 560 L206 432 C180 418 150 404 112 382 C96 372 92 350 94 330 C95 322 91 318 88 312 C86 304 90 296 92 292 C88 286 88 278 92 270 C96 262 96 256 90 248 C84 242 66 232 58 222 C56 214 66 206 78 196 C90 182 96 166 98 148 C102 112 118 66 175 38 Z', fill: skin, stroke: skinS, 'stroke-width': 1.5 }, S);
  /* nasal cavity */
  el('path', { d: 'M116 186 C160 168 250 160 318 168 C346 176 356 200 358 228 L352 238 C330 240 304 238 292 236 L140 248 C126 238 116 216 112 200 Z', fill: nasal }, S);
  ['M150 196 C190 186 240 186 280 196', 'M150 214 C200 206 250 206 300 216', 'M160 232 C210 226 250 226 286 230'].forEach((d) => el('path', { d, fill: 'none', stroke: '#efc3ca', 'stroke-width': 5, 'stroke-linecap': 'round', opacity: 0.9 }, S));
  /* mouth and throat */
  el('path', { d: 'M112 292 L126 262 L210 249 L292 251 L352 240 L360 300 L360 472 L348 512 L326 512 L328 404 Z', fill: cavity }, S);
  el('path', { d: 'M362 226 C372 300 374 420 368 520', fill: 'none', stroke: '#9a7bc4', 'stroke-width': 12, 'stroke-linecap': 'round', opacity: 0.85 }, S);
  /* oesophagus and windpipe */
  el('path', { d: 'M362 470 L376 470 L380 560 L360 560 Z', fill: '#e48f96', stroke: '#c4707a' }, S);
  el('rect', { x: 326, y: 486, width: 32, height: 74, rx: 6, fill: '#f0d9a0', stroke: '#cdb06a' }, S);
  for (let y = 496; y < 560; y += 12) el('line', { x1: 328, y1: y, x2: 356, y2: y, stroke: '#cdb06a', 'stroke-width': 1.2 }, S);
  el('path', { d: 'M330 500 L354 496 M330 508 L354 508', stroke: '#8f2532', 'stroke-width': 3, 'stroke-linecap': 'round' }, S);
  el('path', { d: 'M334 414 C348 420 354 444 352 474 C344 472 338 450 332 430 Z', fill: '#f3dfa0', stroke: '#cdb06a', 'stroke-width': 1 }, S);
  /* hard palate (bone) with its lining */
  el('path', { d: 'M124 254 C150 246 210 238 252 239 C272 240 284 242 294 246 L294 252 C284 250 272 249 252 249 C210 249 160 254 126 263 Z', fill: 'url(#mkx-bone)', stroke: '#cdb06a', 'stroke-width': 1 }, S);
  el('path', { d: 'M126 263 C160 255 210 250 252 250 C272 250 284 251 294 252', fill: 'none', stroke: mucosa, 'stroke-width': 3 }, S);

  /* the row of teeth, seen from the side (front teeth, canine, premolars, molars) */
  const tgS = el('linearGradient', { id: 'mkx-toothSide', x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
  el('stop', { offset: 0, 'stop-color': '#ffffff' }, tgS);
  el('stop', { offset: 1, 'stop-color': '#efe5d2' }, tgS);
  const ROW = TEETH_ROW;
  /* one crown in profile: narrower at the gum, rounded at the biting edge; molars show two cusps, the canine a point */
  const crown = (kind, cx, w, gum, edge, parent) => {
    const s = Math.sign(edge - gum), x0 = cx - w / 2, x1 = cx + w / 2, n = w * 0.12;
    let tip;
    if (kind === 'mol') tip = `L${x1} ${edge - s * 4} Q${x1} ${edge} ${x1 - w * 0.22} ${edge} Q${cx} ${edge - s * 2.5} ${x0 + w * 0.22} ${edge} Q${x0} ${edge} ${x0} ${edge - s * 4}`;
    else if (kind === 'can') tip = `L${x1} ${edge - s * 5} Q${x1 - 1} ${edge - s * 1} ${cx} ${edge + s * 2} Q${x0 + 1} ${edge - s * 1} ${x0} ${edge - s * 5}`;
    else if (kind === 'pre') tip = `L${x1} ${edge - s * 5} Q${x1} ${edge + s * 0.5} ${cx} ${edge + s * 0.5} Q${x0} ${edge + s * 0.5} ${x0} ${edge - s * 5}`;
    else tip = `L${x1 - 0.5} ${edge - s * 2} Q${x1 - 1} ${edge} ${cx} ${edge} Q${x0 + 1} ${edge} ${x0 + 0.5} ${edge - s * 2}`;
    el('path', { d: `M${x0 + n} ${gum} L${x1 - n} ${gum} Q${x1} ${gum + s * 4} ${x1} ${gum + s * 8} ${tip} Q${x0} ${gum + s * 4} ${x0 + n} ${gum} Z`, fill: 'url(#mkx-toothSide)', stroke: '#c9b99c', 'stroke-width': 0.9 }, parent);
  };
  const UE = 283;
  ROW.forEach(([k, cx, w, h]) => crown(k, cx, w, UE - h, UE, S));
  /* scalloped gum over the necks of the teeth */
  el('path', { d: 'M110 ' + (UE - ROW[0][3] - 5) + ' L110 ' + (UE - ROW[0][3] + 1) + ' Q116 ' + (UE - ROW[0][3] - 4) + ' 120.5 ' + (UE - ROW[0][3] + 2) + ' ' + ROW.map(([, cx, w, h]) => `L${cx - w / 2} ${UE - h + 2} Q${cx} ${UE - h - 3} ${cx + w / 2} ${UE - h + 2}`).join(' ') + ` L${ROW.at(-1)[1] + ROW.at(-1)[2] / 2} ${UE - ROW.at(-1)[3] - 5} Q200 ${UE - 20} 110 ${UE - ROW[0][3] - 6} Z`, fill: '#e88c9c', stroke: '#c95d70', 'stroke-width': 1 }, S);
  const velum = el('path', { fill: 'none', stroke: '#e48b99', 'stroke-width': 14, 'stroke-linecap': 'round' }, S);
  el('path', { d: 'M120 262 C121.5 270 121 277 119 284 L113.5 285 C111.5 278 110.5 270 112 262 Z', fill: 'url(#mkx-toothSide)', stroke: '#c9b99c', 'stroke-width': 1 }, S);

  /* lower jaw: bone, tooth and lip move together */
  const jawG = el('g', {}, S);
  el('path', { d: 'M106 334 C114 328 124 328 132 336 C150 362 180 386 212 398 L214 408 C176 406 140 394 112 384 C100 374 98 352 106 334 Z', fill: 'url(#mkx-bone)', stroke: '#cdb06a', 'stroke-width': 1 }, jawG);
  ROW.forEach(([k, cx, w, h]) => crown(k, cx - 1, w, UE + 1 + h * 0.95, UE + 1, jawG));
  el('path', { d: 'M111 ' + (UE + ROW[0][3] * 0.95 + 5) + ' L111 ' + (UE + ROW[0][3] * 0.95 - 1) + ' Q116 ' + (UE + ROW[0][3] * 0.95 + 4) + ' 120 ' + (UE + ROW[0][3] * 0.95 - 1) + ' ' + ROW.map(([, cx, w, h]) => `L${cx - 1 - w / 2} ${UE + h * 0.95 - 1} Q${cx - 1} ${UE + h * 0.95 + 4} ${cx - 1 + w / 2} ${UE + h * 0.95 - 1}`).join(' ') + ` L${ROW.at(-1)[1] - 1 + ROW.at(-1)[2] / 2} ${UE + ROW.at(-1)[3] * 0.95 + 6} Q200 ${UE + 25} 111 ${UE + ROW[0][3] * 0.95 + 6} Z`, fill: '#e88c9c', stroke: '#c95d70', 'stroke-width': 1 }, jawG);
  el('path', { d: 'M115 284 L119 284 C120.5 290 120.5 297 119.5 303 L112.5 303 C112 296 113 290 115 284 Z', fill: 'url(#mkx-toothSide)', stroke: '#c9b99c', 'stroke-width': 1 }, jawG);
  const lowLip = el('path', { fill: '#d98080', stroke: '#b8636a', 'stroke-width': 1.2 }, jawG);

  /* tongue, with its muscle fibres clipped to its outline */
  const tongue = el('path', { id: 'mkx-tongue', fill: tongueC, stroke: tongueS, 'stroke-width': 1.5 }, S);
  const cp = el('clipPath', { id: 'mkx-tclip' }, defs);
  el('use', { href: '#mkx-tongue' }, cp);
  const fib = el('g', { 'clip-path': 'url(#mkx-tclip)', fill: 'none', stroke: '#ef9aa0', 'stroke-width': 1.3, opacity: 0.5 }, S);
  for (let i = 0; i < 9; i++) {
    const a = -2.6 + i * 0.28;
    el('path', { d: `M240 440 Q${240 + Math.cos(a) * 90} ${440 + Math.sin(a) * 150} ${240 + Math.cos(a) * 200} ${440 + Math.sin(a) * 200}` }, fib);
  }
  for (let y = 300; y < 400; y += 22) el('path', { d: `M120 ${y} C200 ${y - 10} 280 ${y + 4} 340 ${y + 20}`, stroke: '#c4545c', opacity: 0.4 }, fib);

  const upLip = el('path', { fill: '#d98080', stroke: '#b8636a', 'stroke-width': 1.2 }, S);
  const glow = el('ellipse', { fill: hi, opacity: 0, filter: 'url(#mkx-blur)' }, S);
  const glowRing = el('ellipse', { fill: 'none', stroke: hi, 'stroke-width': 2.5, opacity: 0 }, S);
  const qafWaves = el('g', { opacity: 0, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' }, S);
  for (let r = 6; r <= 18; r += 6) el('path', { d: `M${300 - r} ${262 - r * 0.2} Q${304} ${250 - r} ${300 + r} ${262 - r * 0.9}` }, qafWaves);
  const lipWaves = el('g', { opacity: 0, fill: 'none', stroke: '#7a2e39', 'stroke-width': 2, 'stroke-linecap': 'round' }, SV);
  for (let r = 8; r <= 24; r += 8) el('path', { d: `M${80 - r * 0.4} ${298 - r} Q${72 - r} 298 ${80 - r * 0.4} ${298 + r}` }, lipWaves);
  const noseWaves = el('g', { opacity: 0, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' }, S);
  [[180, 205], [230, 200], [280, 206]].forEach(([x, y]) => { for (let r = 6; r <= 18; r += 6) el('path', { d: `M${x - r} ${y + r * 0.6} Q${x} ${y - r * 0.5} ${x + r} ${y + r * 0.6}` }, noseWaves); });
  const nasalGlow = el('ellipse', { cx: 235, cy: 205, rx: 100, ry: 22, fill: '#9a7bc4', opacity: 0, filter: 'url(#mkx-blur)' }, S);
  const waves = el('g', { opacity: 0, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' }, S);
  [[170, 272], [215, 269], [260, 272]].forEach(([x, y]) => { for (let r = 6; r <= 18; r += 6) el('path', { d: `M${x - r} ${y + r * 0.6} Q${x} ${y - r * 0.5} ${x + r} ${y + r * 0.6}` }, waves); });

  /* labels */
  const LG = el('g', { 'font-family': 'Hanken Grotesk, sans-serif', 'font-size': 15, fill: '#4a3d36' }, SV);
  const lab = (tx, ty, px, py, en, ar, anchor) => {
    el('line', { x1: tx + (anchor === 'end' ? 6 : -6), y1: ty - 5, x2: px, y2: py, stroke: '#a8968a', 'stroke-width': 1 }, LG);
    const t = el('text', { x: tx, y: ty, 'text-anchor': anchor || 'start' }, LG);
    t.textContent = en;
    const a = el('text', { x: tx, y: ty + 19, 'text-anchor': anchor || 'start', 'font-family': 'Noto Naskh Arabic, serif', 'font-size': 15, fill: '#7a2e39' }, LG);
    a.textContent = ar;
  };

  function setLetter(id) {
    LG.replaceChildren();
    SIDE_LABELS[id].forEach((a) => lab(...a));
    SIDE_LABELS[id].forEach((a) => el('circle', { cx: a[2], cy: a[3], r: 3.5, fill: '#4a3d36' }, LG));
  }

  function draw(p, letter) {
    const top = p.t.map(([x, y]) => [x, y + p.jaw * fx(x)]);
    const bot = BOTTOM.map(([x, y]) => [x, y + p.jaw * fx(x)]);
    tongue.setAttribute('d', smooth(top.concat(bot.slice(1, -1))));
    jawG.setAttribute('transform', `translate(${-4 * p.round} ${p.jaw})`);
    const r = p.round, s = p.spread, c = p.close;
    upLip.setAttribute('d', `M96 262 C${100 - 6 * r} 270 ${92 - 8 * r} 282 ${94 - 6 * r} ${292 + 2 * r + 3 * c} C${100 - 2 * r} ${298 + 3 * c} ${110 + 3 * s} ${296 + 3 * c} ${114 + 2 * s} ${292 + 2 * c} C110 284 108 274 104 264 Z`);
    lowLip.setAttribute('d', `M${94 - 4 * r} ${306 - 4 * r} C${100 - 2 * r} ${300 - 3 * r} ${110 + 3 * s} ${300 - 2 * r} ${114 + 2 * s} ${304} C112 314 106 324 98 326 C${92 - 4 * r} 322 ${90 - 4 * r} 314 ${94 - 4 * r} ${306 - 4 * r} Z`);
    lowLip.setAttribute('transform', `translate(${8 * p.lipF - 1 * c} ${-13 * p.lipF - 5 * c})`);
    nasalGlow.setAttribute('opacity', (p.nasal * p.glow * 0.6).toFixed(3));
    noseWaves.setAttribute('opacity', (p.nasal * p.glow).toFixed(3));
    lipWaves.setAttribute('opacity', letter.id === 'waw' ? p.glow.toFixed(3) : 0);
    qafWaves.setAttribute('opacity', letter.id === 'qaf' ? p.glow.toFixed(3) : 0);
    const tip = p.velum;
    velum.setAttribute('d', `M290 247 C312 ${252 - 8 * tip} ${326 + 10 * tip} ${268 - 14 * tip} ${322 + 30 * tip} ${310 - 48 * tip}`);
    const g = letter.glow;
    for (const e of [glow, glowRing]) { e.setAttribute('cx', g.x); e.setAttribute('cy', g.y); e.setAttribute('rx', g.rx); e.setAttribute('ry', g.ry); }
    glow.setAttribute('opacity', (p.glow * 0.45).toFixed(3));
    LG.setAttribute('opacity', p.glow.toFixed(3));
    waves.setAttribute('opacity', letter.waves ? (p.glow * 0.9).toFixed(3) : 0);
    glowRing.setAttribute('opacity', p.glow.toFixed(3));
  }

  const showLabels = (on) => { LG.style.display = on ? '' : 'none'; };

  return { setLetter, draw, showLabels };
}
