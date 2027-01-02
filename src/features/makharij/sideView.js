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

// Open Catmull-Rom curve through the points (for outlines that are not closed shapes).
const openCurve = (pts) => {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6} ${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6} ${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]} ${p2[1]}`;
  }
  return d;
};

const skin = '#f3d6c1', skinS = '#d9b79e', cavity = '#8e3442', nasal = '#a8404e' /* dark air spaces, as in the book (owner approved, 2026-12-16) */, mucosa = '#e9b8c0';
const airC = '#dcf0f9'; // breath: a blue-white, clear on the dark air space
const tongueC = '#dc6a70', tongueS = '#a9424c', hi = '#7a2e39';

export function createSideView(SV) {
  SV.replaceChildren();
  const defs = el('defs', {}, SV);
  el('rect', { x: 14, y: 84, width: 380, height: 486, rx: 16 }, el('clipPath', { id: 'mkx-crop' }, defs));
  const S = el('g', { 'clip-path': 'url(#mkx-crop)' }, SV);
  const bp = el('pattern', { id: 'mkx-bone', width: 8, height: 8, patternUnits: 'userSpaceOnUse' }, defs);
  el('rect', { width: 8, height: 8, fill: '#efdfc0' }, bp);
  const f = el('filter', { id: 'mkx-blur', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
  el('feGaussianBlur', { stdDeviation: 5 }, f);

  /* Static anatomy traced from at-Tajwīd al-Muṣawwar p. 107 (owner approved, 2026-12-16). The book's picture was
     scaled onto this drawing by the upper incisor edge and the back wall of the throat, so the tongue,
     teeth and every letter's pose stay where they were. Points are in this drawing's units. */
  const B = (pts) => smooth(pts);
  /* head and neck, without the lips (they move, see below) */
  el('path', { d: B([[98, 80], [180, 60], [260, 100], [310, 170], [337, 190], [353, 213], [367, 240], [373, 270], [380, 310], [387, 343], [400, 437], [410, 503], [417, 537], [420, 580], [262, 580], [260, 530], [252, 495], [236, 472], [205, 461], [175, 456], [140, 453], [110, 447], [90, 433], [82, 417], [80, 400], [83, 380], [88, 362], [104, 352], [113, 335], [113, 300], [110, 262], [100, 230], [75, 223], [67, 217], [47, 213], [35, 207], [25, 193], [22, 180], [24, 167], [33, 153], [45, 140], [63, 120], [82, 100]]), fill: skin, stroke: skinS, 'stroke-width': 1.5 }, S);
  /* nasal cavity: shown only for the ghunnah (م), filled as in at-Tajwīd al-Muṣawwar p. 122 */
  const nasalCav = el('g', { opacity: 0 }, S);
  el('path', { d: B([[40, 205], [34, 190], [38, 172], [50, 152], [68, 128], [90, 105], [120, 92], [170, 88], [225, 105], [270, 140], [310, 182], [340, 212], [355, 250], [347, 260], [320, 237], [280, 220], [230, 210], [180, 201], [133, 198], [90, 205], [60, 208]]), fill: nasal, stroke: mucosa, 'stroke-width': 1.5 }, nasalCav);
  /* nasal passage, running back over the palate and down the back of the throat */
  el('path', { d: B([[90, 205], [133, 198], [180, 201], [230, 210], [280, 220], [320, 237], [347, 260], [362, 287], [368, 313], [358, 312], [350, 282], [330, 258], [300, 240], [283, 232], [247, 223], [180, 213], [133, 204], [96, 211]]), fill: nasal, stroke: mucosa, 'stroke-width': 1.5, 'data-part': 'nasal' }, S);
  /* mouth and throat (air) */
  el('path', { d: 'M112 292 L121 266 C140 248 165 233 190 230 C220 228 260 236 290 247 C325 258 352 280 362 318 C368 350 371 400 369 440 L352 470 L330 470 L328 404 L300 404 L240 380 L160 350 L126 322 Z', fill: cavity, 'data-part': 'cavity' }, S);
  el('path', { d: 'M345 228 C366 250 372 290 373 330 C374 390 376 440 377 468', fill: 'none', stroke: '#9a7bc4', 'stroke-width': 12, 'stroke-linecap': 'round', opacity: 0.85 }, S);
  /* below the tongue: floor of the mouth, hyoid, epiglottis, larynx, windpipe and oesophagus */
  el('path', { d: 'M158 392 C195 396 228 402 254 414 L253 426 C222 418 190 413 158 412 Z', fill: '#e48f96', stroke: '#c4707a', 'stroke-width': 1 }, S);
  for (const y of [399, 405]) el('path', { d: `M164 ${y} C200 ${y + 2} 228 ${y + 6} 250 ${y + 13}`, fill: 'none', stroke: '#c4707a', 'stroke-width': 0.8, opacity: 0.6 }, S);
  el('path', { d: 'M158 412 C190 413 222 418 253 426 L252 440 C222 442 190 440 158 434 Z', fill: '#eda5ae', stroke: '#c4707a', 'stroke-width': 1 }, S);
  for (const x of [175, 195, 215, 235]) el('path', { d: `M${x} ${416 + (x - 158) * 0.08} q3 6 0 ${16 - (x - 158) * 0.04}`, fill: 'none', stroke: '#e48f96', 'stroke-width': 1, opacity: 0.8 }, S);
  el('path', { d: 'M352 410 C338 440 318 470 300 505 L300 580 L368 580 L368 470 C368 440 369 420 368 400 Z', fill: '#e48f96', stroke: '#c4707a', 'stroke-width': 1 }, S);
  el('path', { d: 'M368 474 C372 468 382 468 386 474 L394 580 L368 580 Z', fill: '#d27a86', stroke: '#c4707a', 'stroke-width': 1 }, S);
  el('path', { d: 'M262 430 L330 418 C318 440 306 465 296 492 L282 488 C276 470 270 450 262 430 Z', fill: 'url(#mkx-bone)', stroke: '#cdb06a', 'stroke-width': 1 }, S);
  el('path', { d: 'M256 438 L266 436 L274 580 L262 580 Z', fill: '#eda5ae', stroke: '#c4707a', 'stroke-width': 0.8 }, S);
  el('path', { d: 'M250 420 C255 412 272 410 277 416 C274 424 266 426 262 432 C262 440 254 444 249 438 C246 430 246 425 250 420 Z', fill: '#efdfc0', stroke: '#cdb06a', 'stroke-width': 1 }, S);
  el('path', { d: 'M282 488 L300 494 L306 580 L274 580 Z', fill: '#f0d9a0', stroke: '#cdb06a', 'stroke-width': 1 }, S);
  for (let y = 500; y < 580; y += 12) el('line', { x1: 278, y1: y, x2: 302, y2: y, stroke: '#cdb06a', 'stroke-width': 1.2 }, S);
  /* The breath of the madd letters (owner, 2027-01-02): as in both books, the air space of the throat and mouth is one open
     passage from the vocal folds to the lips. It fills with a pale shade, as in al-Fatḥ ar-Rabbānī p. 29. */
  const airClip = el('clipPath', { id: 'mkx-airway' }, defs);
  el('path', { d: 'M112 292 L121 266 C140 248 165 233 190 230 C220 228 260 236 290 247 C325 258 352 280 362 318 C368 350 371 400 369 440 L352 470 L330 470 L328 404 L300 404 L240 380 L160 350 L126 322 Z' }, airClip);
  el('path', { d: 'M352 410 C338 440 318 470 300 505 L300 580 L368 580 L368 470 C368 440 369 420 368 400 Z' }, airClip);
  const af = el('filter', { id: 'mkx-air-soft', x: '-20%', y: '-20%', width: '140%', height: '140%' }, defs);
  el('feGaussianBlur', { stdDeviation: 3.5 }, af);
  const air = el('g', { 'clip-path': 'url(#mkx-airway)', opacity: 0 }, S);
  el('path', { d: B([[112, 300], [122, 276], [145, 256], [190, 239], [245, 243], [300, 258], [338, 284], [355, 325], [361, 380], [363, 440], [361, 498], [334, 506], [304, 503], [322, 466], [340, 432], [346, 402], [330, 372], [290, 345], [200, 340], [126, 326]]), fill: airC, filter: 'url(#mkx-air-soft)' }, air);
  const epi = 'M362 372 C366 380 362 395 352 410 C340 430 322 460 300 500 L292 497 C312 458 330 425 344 402 C352 388 355 378 362 372 Z';
  el('path', { d: epi, fill: '#eda5ae', stroke: '#eda5ae', 'stroke-width': 6, 'stroke-linejoin': 'round' }, S);
  el('path', { d: epi, fill: '#f3dfa0', stroke: '#cdb06a', 'stroke-width': 1 }, S);
  /* vocal folds, seen as pale bulges inside the larynx */
  el('ellipse', { cx: 361, cy: 468, rx: 4, ry: 10, fill: '#f0b3bd', opacity: 0.45 }, S);
  el('ellipse', { cx: 359, cy: 498, rx: 3, ry: 7, fill: '#f0b3bd', opacity: 0.35 }, S);
  /* upper jaw and hard palate (bone), with its lining */
  el('path', { d: B([[95, 210], [133, 204], [180, 213], [247, 223], [283, 232], [286, 239], [260, 236], [213, 230], [190, 228], [167, 232], [150, 240], [135, 252], [121, 264], [112, 262], [108, 250], [102, 230], [97, 215]]), fill: 'url(#mkx-bone)', stroke: '#cdb06a', 'stroke-width': 1 }, S);
  el('path', { d: 'M121 266 C135 254 150 243 170 236 C190 231 215 232 240 237 C262 239 276 240 288 242', fill: 'none', stroke: mucosa, 'stroke-width': 3 }, S);
  /* inside of the lips, seen through the mouth opening */
  el('path', { d: 'M100 289 L116 290 L116 314 L98 314 Z', fill: '#d98080' }, S);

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
  const velumG = el('g', {}, S);
  const velum = el('path', { fill: 'none', stroke: '#eda5ae', 'stroke-width': 16, 'stroke-linecap': 'round' }, velumG);
  const velumCore = el('path', { fill: 'none', stroke: '#c95d70', 'stroke-width': 7, 'stroke-linecap': 'round' }, velumG);
  el('path', { d: 'M120 262 C121.5 270 121 277 119 284 L113.5 285 C111.5 278 110.5 270 112 262 Z', fill: 'url(#mkx-toothSide)', stroke: '#c9b99c', 'stroke-width': 1 }, S);

  /* lower jaw: bone, tooth and lip move together */
  const jawG = el('g', {}, S);
  el('path', { d: smooth([[117, 305], [125, 304], [140, 312], [150, 333], [158, 350], [164, 373], [166, 397], [163, 417], [150, 433], [130, 430], [115, 417], [113, 397], [114, 357], [115, 330]]), fill: 'url(#mkx-bone)', stroke: '#cdb06a', 'stroke-width': 1 }, jawG);
  ROW.forEach(([k, cx, w, h]) => crown(k, cx - 1, w, UE + 1 + h * 0.95, UE + 1, jawG));
  el('path', { d: 'M111 ' + (UE + ROW[0][3] * 0.95 + 5) + ' L111 ' + (UE + ROW[0][3] * 0.95 - 1) + ' Q116 ' + (UE + ROW[0][3] * 0.95 + 4) + ' 120 ' + (UE + ROW[0][3] * 0.95 - 1) + ' ' + ROW.map(([, cx, w, h]) => `L${cx - 1 - w / 2} ${UE + h * 0.95 - 1} Q${cx - 1} ${UE + h * 0.95 + 4} ${cx - 1 + w / 2} ${UE + h * 0.95 - 1}`).join(' ') + ` L${ROW.at(-1)[1] - 1 + ROW.at(-1)[2] / 2} ${UE + ROW.at(-1)[3] * 0.95 + 6} Q200 ${UE + 25} 111 ${UE + ROW[0][3] * 0.95 + 6} Z`, fill: '#e88c9c', stroke: '#c95d70', 'stroke-width': 1 }, jawG);
  el('path', { d: 'M115 284 L119 284 C120.5 290 120.5 297 119.5 303 L112.5 303 C112 296 113 290 115 284 Z', fill: 'url(#mkx-toothSide)', stroke: '#c9b99c', 'stroke-width': 1 }, jawG);
  const lowLip = el('path', { fill: skin }, jawG);
  const lowLipEdge = el('path', { fill: 'none', stroke: skinS, 'stroke-width': 1.5 }, jawG);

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

  /* the base of the tongue: drawn after the moving tongue, its top edge sits 1 unit inside the tongue's
     underside (which only moves with the jaw), so tongue and base read as one body down to the floor */
  const baseTop = BOTTOM.slice(1, -1).reverse().map(([x, y]) => [x, y - 1]); // from under the tip's back, not the tip
  const baseD = 'M' + baseTop.map((q) => q.join(' ')).join(' L') + ' L340 398 C346 404 340 414 322 416 L278 414 L254 412 C228 402 195 396 166 393 L164 373 L158 350 Z';
  el('path', { d: baseD }, el('clipPath', { id: 'mkx-bclip' }, defs));
  const base = el('g', {}, S);
  el('path', { d: baseD, fill: tongueC }, base);
  const baseFib = el('g', { 'clip-path': 'url(#mkx-bclip)', fill: 'none', stroke: '#ef9aa0', 'stroke-width': 1.2, opacity: 0.45 }, base);
  for (let i = 0; i < 7; i++) { const a = -0.25 - i * 0.22; el('path', { d: `M168 392 q${Math.cos(a) * 60} ${Math.sin(a) * 30} ${Math.cos(a) * 150} ${Math.sin(a) * 60}` }, baseFib); }
  el('path', { d: 'M340 398 C346 404 340 414 322 416 L278 414', fill: 'none', stroke: tongueS, 'stroke-width': 1.5 }, base);
  const upLip = el('path', { fill: skin }, S);
  const upLipEdge = el('path', { fill: 'none', stroke: skinS, 'stroke-width': 1.5 }, S);
  /* the same breath leaving between the lips, spreading and fading */
  const pg = el('linearGradient', { id: 'mkx-plume', gradientUnits: 'userSpaceOnUse', x1: 112, y1: 0, x2: 16, y2: 0 }, defs);
  [[0, airC, 1], [0.3, '#b9dcec', 1], [0.65, '#9fcde3', 0.85], [1, '#9fcde3', 0]].forEach(([o, c, a]) => el('stop', { offset: o, 'stop-color': c, 'stop-opacity': a }, pg));
  const pf = el('filter', { id: 'mkx-plume-soft', x: '-20%', y: '-40%', width: '140%', height: '180%' }, defs);
  el('feGaussianBlur', { stdDeviation: 1.6 }, pf);
  const plume = el('path', { fill: 'url(#mkx-plume)', filter: 'url(#mkx-plume-soft)', opacity: 0 }, S);
  const glow = el('ellipse', { fill: hi, opacity: 0, filter: 'url(#mkx-blur)' }, S);
  const glowRing = el('ellipse', { fill: 'none', stroke: hi, 'stroke-width': 2.5, opacity: 0 }, S);
  const qafWaves = el('g', { opacity: 0, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round', transform: 'translate(14 2)' }, S);
  for (let r = 6; r <= 18; r += 6) el('path', { d: `M${300 - r} ${262 - r * 0.2} Q${304} ${250 - r} ${300 + r} ${262 - r * 0.9}` }, qafWaves);
  const lipWaves = el('g', { opacity: 0, fill: 'none', stroke: '#7a2e39', 'stroke-width': 2, 'stroke-linecap': 'round' }, SV);
  for (let r = 8; r <= 24; r += 8) el('path', { d: `M${54 - r * 0.4} ${297 - r} Q${46 - r} 297 ${54 - r * 0.4} ${297 + r}` }, lipWaves);
  const noseWaves = el('g', { opacity: 0, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' }, S);
  // the book's arcs: a dot with three arcs on its front side, in the nose, mid-cavity and at the back
  [[66, 176], [150, 140], [250, 160]].forEach(([x, y]) => {
    el('circle', { cx: x, cy: y, r: 2.5, fill: '#fff', stroke: 'none' }, noseWaves);
    for (let r = 7; r <= 21; r += 7) el('path', { d: `M${x - r * 0.35} ${y - r} Q${x - r * 1.25} ${y} ${x - r * 0.35} ${y + r}` }, noseWaves);
  });
  const waves = el('g', { opacity: 0, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' }, S);
  /* istiʿlāʾ (ض ق): an arrow on the back of the tongue showing it rise toward the palate, at contact only.
     The page names it in a note under the title. */
  const rise = el('g', { opacity: 0 }, S);
  const arcs = el('g', { opacity: 0, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' }, S);
  const riseArrow = el('path', { fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, rise);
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

  function setLetter(id, letter) {
    LG.replaceChildren();
    const labels = SIDE_LABELS[id] || letter?.sideLabels || [];
    labels.forEach((a) => lab(...a));
    labels.forEach((a) => el('circle', { cx: a[2], cy: a[3], r: 3.5, fill: '#4a3d36' }, LG));
    // The book's sound arcs for the throat letters (al-Muṣawwar pp. 98–100): a dot at the makhraj and
    // three arcs opening up toward the mouth.
    arcs.replaceChildren();
    if (letter?.arcs && typeof letter.arcs === 'object') {
      // On the palate (pp. 102–105): the dot sits on the palate and the arcs open down and forward into the mouth.
      const { x, y } = letter.arcs;
      el('circle', { cx: x, cy: y, r: 2.5, fill: '#fff', stroke: 'none' }, arcs);
      for (let r = 10; r <= 30; r += 10) el('path', { d: `M${x - r} ${y - r * 0.1} A${r} ${r} 0 0 0 ${x - r * 0.1} ${y + r}` }, arcs);
    } else if (letter?.arcs) {
      const { x, y } = letter.glow;
      el('circle', { cx: x, cy: y, r: 2.5, fill: '#fff', stroke: 'none' }, arcs);
      for (let r = 8; r <= 24; r += 8) el('path', { d: `M${x - r} ${y - r * 0.15} Q${x - r * 0.6} ${y - r * 1.05} ${x + r * 0.15} ${y - r}` }, arcs);
    }
  }

  function draw(p, letter) {
    const top = p.t.map(([x, y]) => [x, y + p.jaw * fx(x)]);
    const bot = BOTTOM.map(([x, y]) => [x, y + p.jaw * fx(x)]);
    tongue.setAttribute('d', smooth(top.concat(bot.slice(1, -1))));
    jawG.setAttribute('transform', `translate(${-4 * p.round} ${p.jaw})`);
    const r = p.round, s = p.spread, c = p.close;
    // Lips: the book's shapes. Moves measured from at-Tajwīd al-Muṣawwar against p. 107 (rest):
    // close (ب م, pp. 121–122): upper lip down 6, lower lip up 10, so they meet with no gap.
    // lipF (ف, p. 119): upper lip up 6; lower lip up 25 and back 14, under the edges of the upper front teeth.
    // round (و, p. 120): both lip edges forward 10–12 and nearly closed, a small opening.
    const f = p.lipF;
    const dn = 2 * r + 6 * c - 6 * f;
    // Only the outer edge of each lip is outlined, so the lips read as part of the face.
    const upFront = [[75, 223], [78, 237], [76, 253], [71 - 7 * r, 262], [69 - 10 * r, 273 + r], [75 - 14 * r, 285 + dn], [87 - 14 * r, 291 + dn], [103 - 9 * r, 293 + dn], [111 + 2 * s, 292 + dn]];
    upLip.setAttribute('d', smooth([...upFront, [111, 262], [100, 232], [85, 224]]));
    upLipEdge.setAttribute('d', openCurve(upFront));
    const lowFront = [[111 + 2 * s, 311 - 3 * r], [100 - 6 * r, 309 - 6 * r], [88 - 12 * r, 312 - 6 * r], [79 - 10 * r, 318 - 4 * r], [74 - 6 * r, 328], [75 - 4 * r, 340], [81, 350], [89, 358]];
    lowLip.setAttribute('d', smooth([...lowFront, [102, 356], [113, 345], [114, 325]]));
    lowLipEdge.setAttribute('d', openCurve(lowFront));
    const lt = `translate(${14 * f - 3 * c} ${-25 * f - 10 * c - 8 * r})`;
    lowLip.setAttribute('transform', lt); lowLipEdge.setAttribute('transform', lt);
    nasalCav.setAttribute('opacity', (p.nasal * p.glow).toFixed(3));
    noseWaves.setAttribute('opacity', (p.nasal * p.glow).toFixed(3));
    lipWaves.setAttribute('opacity', letter.id === 'waw' ? p.glow.toFixed(3) : 0);
    qafWaves.setAttribute('opacity', letter.id === 'qaf' ? p.glow.toFixed(3) : 0);
    const tip = p.velum;
    const dw = 1 - tip; // 0 = raised against the throat wall (book p. 107), 1 = lowered for the nose
    const vd = `M284 239 C${320 - 15 * dw} ${248 + 7 * dw} ${352 - 30 * dw} ${262 + 18 * dw} ${358 - 34 * dw} ${312 + 14 * dw}`;
    velum.setAttribute('d', vd); velumCore.setAttribute('d', vd);
    const g = letter.glow;
    for (const e of [glow, glowRing]) { e.setAttribute('cx', g.x); e.setAttribute('cy', g.y); e.setAttribute('rx', g.rx); e.setAttribute('ry', g.ry); }
    glow.setAttribute('opacity', (p.glow * 0.45).toFixed(3));
    LG.setAttribute('opacity', p.glow.toFixed(3));
    waves.setAttribute('opacity', letter.waves ? (p.glow * 0.9).toFixed(3) : 0);
    glowRing.setAttribute('opacity', p.glow.toFixed(3));
    if (letter.rise) {
      const { x, top } = letter.rise, tip = top + 12;
      riseArrow.setAttribute('d', `M${x} ${tip + 44} L${x} ${tip} M${x - 8} ${tip + 9} L${x} ${tip} L${x + 8} ${tip + 9}`);
    }
    rise.setAttribute('opacity', letter.rise ? p.glow.toFixed(3) : 0);
    arcs.setAttribute('opacity', letter.arcs ? p.glow.toFixed(3) : 0);
    air.setAttribute('opacity', letter.jawf ? p.glow.toFixed(3) : 0);
    plume.setAttribute('opacity', letter.jawf ? p.glow.toFixed(3) : 0);
    if (letter.jawf) {
      // from behind the front teeth, through the opening of the lips, then widening in front of the mouth
      const up = 293 + dn, low = 310 - 14 * r + p.jaw, lip = 84 - 14 * r, w = 15 + (low - up) * 0.55;
      const mid = (up + low) / 2;
      plume.setAttribute('d', `M115 ${up + 2} L${lip} ${up + 1} C${lip - 16} ${up - 2} ${lip - 30} ${mid - w} 14 ${mid - w - 6} L14 ${mid + w + 6} C${lip - 30} ${mid + w} ${lip - 16} ${low + 2} ${lip} ${low - 1} L115 ${low - 1} Z`);
      arcs.setAttribute('stroke', hi);
    } else arcs.setAttribute('stroke', '#fff');
  }

  const showLabels = (on) => { LG.style.display = on ? '' : 'none'; };

  return { setLetter, draw, showLabels };
}
