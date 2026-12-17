// Animation controller, ported from handover/makharij-prototype.html (go / play / wait).
// Views register a draw(pose, letter) function; the controller owns the timing.
import { P, lerp, ease } from './pose';

export function createEngine({ views, onStatus, onPlayLabel, onContact }) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cur = P({}), letter = null, anim = 0, timer = 0;
  let slow = false, hold = false, atContact = false, playing = false, dead = false;

  const draw = (p) => { views.forEach((v) => v.draw(p, letter)); cur = p; };

  const go = (to, ms) => new Promise((res) => {
    cancelAnimationFrame(anim);
    const from = cur, d = reduce ? 1 : ms * (slow ? 4 : 1), t0 = performance.now();
    const f = (now) => {
      if (dead) return;
      const t = Math.min(1, (now - t0) / d);
      draw(lerp(from, to, ease(t)));
      if (t < 1) anim = requestAnimationFrame(f); else res();
    };
    anim = requestAnimationFrame(f);
  });
  const wait = (ms) => new Promise((r) => { timer = setTimeout(r, reduce ? 0 : ms * (slow ? 4 : 1)); });

  async function play() {
    if (playing || !letter) return;
    playing = true;
    if (atContact) {
      onStatus('Returning to the rest position.');
      await go(P({}), 500);
      atContact = false; onPlayLabel('Play'); onStatus('Press Play to repeat.'); playing = false;
      return;
    }
    onPlayLabel('Playing…'); onStatus('Moving to the makhraj…');
    await go(P({}), 200);
    await go(letter.contact, 600);
    onStatus('At the makhraj: the point of articulation of ' + letter.syl.sakin + '.');
    onContact?.(letter);
    if (hold) { atContact = true; onPlayLabel('Release'); playing = false; return; }
    await wait(1100);
    onStatus('Returning to the rest position.');
    await go(P({}), 500);
    onPlayLabel('Play'); onStatus('Press Play to repeat.'); playing = false;
  }

  function setLetter(l) {
    cancelAnimationFrame(anim); clearTimeout(timer);
    letter = l; atContact = false; playing = false;
    onPlayLabel('Play'); onStatus('Press Play to show the articulation of this letter.');
    views.forEach((v) => v.setLetter(l.id, l));
    draw(P({}));
  }

  return {
    play,
    setLetter,
    redraw: () => draw(cur),
    setSlow: (v) => { slow = v; },
    setHold: (v) => { hold = v; },
    destroy: () => { dead = true; cancelAnimationFrame(anim); clearTimeout(timer); },
  };
}
