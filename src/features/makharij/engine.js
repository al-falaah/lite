// Animation controller, ported from handover/makharij-prototype.html (go / play / wait).
// Views register a draw(pose, letter) function; the controller owns the timing.
import { P, lerp, ease } from './pose';

export function createEngine({ views, onStatus, onPlayLabel, onSound }) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cur = P({}), letter = null, anim = 0, timer = 0;
  let slow = false, hold = false, atContact = false, playing = false, dead = false, run = 0;

  const draw = (p) => { views.forEach((v) => v.draw(p, letter)); cur = p; };

  const go = (to, ms) => new Promise((res) => {
    cancelAnimationFrame(anim);
    const from = cur, d = reduce ? 1 : ms * (slow ? 4 : 1), t0 = performance.now();
    const f = (now) => {
      if (dead) return;
      const t = Math.max(0, Math.min(1, (now - t0) / d));
      draw(lerp(from, to, ease(t)));
      if (t < 1) anim = requestAnimationFrame(f); else res();
    };
    anim = requestAnimationFrame(f);
  });
  const wait = (ms) => new Promise((r) => { timer = setTimeout(r, reduce ? 0 : ms * (slow ? 4 : 1)); });

  async function play() {
    if (playing || !letter) return;
    playing = true;
    const me = ++run; // a letter change starts a new run; this one then stops where it is
    if (atContact) {
      onStatus('Returning to the rest position.');
      await go(P({}), 500);
      atContact = false; onPlayLabel('Play'); onStatus('Press Play to repeat.'); playing = false;
      return;
    }
    onPlayLabel('Playing…'); onStatus('Moving to the makhraj…');
    await go(P({}), 200);
    if (me !== run) return;
    // onSound plays the recording, if there is one: { started, ended }. At normal speed the tongue starts moving with
    // the voice (owner, 2026-12-18), once the sound is really playing. In slow motion the movement outlasts the
    // syllable, so the voice comes at the makhraj instead.
    let sound = null;
    if (!slow) { sound = onSound?.(letter) || null; if (sound) await sound.started; if (me !== run) return; }
    await go(letter.contact, 600);
    if (me !== run) return;
    onStatus('At the makhraj: the point of articulation of ' + letter.syl.sakin + '.');
    if (slow) sound = onSound?.(letter) || null;
    if (hold) { atContact = true; onPlayLabel('Release'); playing = false; return; }
    // Stay at the makhraj until the recording has finished (slow motion slows the movement, not the voice);
    // with no recording, hold for the usual time.
    if (sound) await Promise.all([sound.ended, wait(slow ? 75 : 300)]); // wait() is 4× in slow motion: 300 ms either way
    else await wait(1100);
    if (me !== run) return;
    onStatus('Returning to the rest position.');
    await go(P({}), 500);
    onPlayLabel('Play'); onStatus('Press Play to repeat.'); playing = false;
  }

  function setLetter(l) {
    cancelAnimationFrame(anim); clearTimeout(timer);
    letter = l; atContact = false; playing = false; run++;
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
