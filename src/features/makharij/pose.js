// Pose maths ported from handover/makharij-prototype.html. Keep in step with it.
import shapes from './data/shapes.json';

export const { REST, BOTTOM, TEETH_ROW, SIDE_LABELS, PAL_LABELS, FCAP } = shapes;

// glottis: 0 = vocal folds apart (rest), 1 = closed together (ء); ه is partly open (al-Muṣawwar p. 98).
export const base = { t: REST, jaw: 0, round: 0, spread: 0, velum: 1, glow: 0, close: 0, lipF: 0, nasal: 0, glottis: 0 };
export const P = (o) => Object.assign({}, base, o);

export const lerp = (a, b, t) => ({
  t: a.t.map((q, i) => [q[0] + (b.t[i][0] - q[0]) * t, q[1] + (b.t[i][1] - q[1]) * t]),
  jaw: a.jaw + (b.jaw - a.jaw) * t,
  round: a.round + (b.round - a.round) * t,
  spread: a.spread + (b.spread - a.spread) * t,
  velum: a.velum + (b.velum - a.velum) * t,
  glow: a.glow + (b.glow - a.glow) * t,
  close: a.close + (b.close - a.close) * t,
  lipF: a.lipF + (b.lipF - a.lipF) * t,
  nasal: a.nasal + (b.nasal - a.nasal) * t,
  glottis: a.glottis + (b.glottis - a.glottis) * t,
});

export const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2);

// How far a point moves with the jaw: 1 at the front of the mouth, 0 at the back.
export const fx = (x) => Math.max(0, Math.min(1, (360 - x) / 240));

// Closed Catmull-Rom spline through the points.
export function smooth(pts) {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6} ${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6} ${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]} ${p2[1]}`;
  }
  return d + 'Z';
}
