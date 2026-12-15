import { useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { LETTERS } from '../features/makharij/letters';
import { createSideView } from '../features/makharij/sideView';
import { createPalView } from '../features/makharij/palView';
import { createEngine } from '../features/makharij/engine';
import '../features/makharij/makharij.css';

// Port of handover/makharij-prototype.html. Build order gate 3: the whole ض page.
const ENABLED = ['dad'];
const letters = LETTERS.filter((l) => ENABLED.includes(l.id));
const DAD_OPTIONS = [['B', 'Both sides'], ['R', 'Right side'], ['L', 'Left side']];

export default function MakharijExplorer() {
  const sideRef = useRef(null);
  const engineRef = useRef(null);
  const palRef = useRef(null);
  const viewsRef = useRef([]);
  const stageRef = useRef(null);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState('Press Play to see this letter move to its makhraj.');
  const [playLabel, setPlayLabel] = useState('Play');
  const [slow, setSlow] = useState(false);
  const [hold, setHold] = useState(false);
  const [labels, setLabels] = useState(true);
  const [dadOpt, setDadOpt] = useState('B');
  const letter = letters[index];

  useEffect(() => {
    const views = [createSideView(sideRef.current), createPalView(palRef.current)];
    viewsRef.current = views;
    const engine = createEngine({ views, onStatus: setStatus, onPlayLabel: setPlayLabel });
    engineRef.current = engine;
    return () => engine.destroy();
  }, []);

  useEffect(() => { engineRef.current.setLetter(letter); }, [letter]);
  useEffect(() => { engineRef.current.setSlow(slow); }, [slow]);
  useEffect(() => { engineRef.current.setHold(hold); }, [hold]);
  useEffect(() => { viewsRef.current.forEach((v) => v.showLabels(labels)); }, [labels]);
  useEffect(() => { viewsRef.current[1].setDadOption(dadOpt); engineRef.current.redraw(); }, [dadOpt]);

  // Keys: space plays, 1–7 pick a letter, L shows or hides labels.
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === ' ') { e.preventDefault(); engineRef.current.play(); }
      else if (e.key.length === 1 && '1234567'.includes(e.key)) { const i = +e.key - 1; if (i < letters.length) setIndex(i); }
      else if (e.key === 'l' || e.key === 'L') setLabels((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const fullScreen = () => {
    try { document.fullscreenElement ? document.exitFullscreen() : stageRef.current.requestFullscreen().catch(() => {}); } catch { /* not supported */ }
  };

  return (
    <div className="mkx">
      <Helmet>
        <title>Makhārij Explorer</title>
        <link href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;600;700&display=swap" rel="stylesheet" />
      </Helmet>
      <header><div className="in">
        <div><h1>Makhārij Explorer</h1><p>Pick a letter and press Play to watch the tongue find its makhraj.</p></div>
        <div className="note">Prototype for review · first-draft drawing, seven letters, sākin only</div>
      </div></header>

      <main>
        <section className="stage" ref={stageRef} aria-label="Animation">
          <div className="ctrl">
            <div className="grp" role="group" aria-label="Letter">
              {letters.map((l, i) => (
                <button key={l.id} className="ar" style={{ fontSize: 26, minWidth: 56 }} aria-label={'Letter ' + l.l}
                  aria-pressed={i === index} onClick={() => setIndex(i)}>{l.l}</button>
              ))}
            </div>
            <div className="sep" />
            <div className="syl ar">{letter.syl.sakin}</div>
          </div>
          <div className="views">
            <div className="view" data-testid="side-view">
              <h2>Side view</h2>
              <svg ref={sideRef} viewBox="40 128 540 432" role="img" aria-label="Side view of the mouth and throat" />
            </div>
            <div className="view" data-testid="second-view">
              <svg ref={palRef} viewBox="0 -28 360 730" role="img" aria-label="The roof of the mouth and the upper teeth seen from below" />
            </div>
          </div>
          {letter.id === 'dad' && (
            <div className="opts" role="group" aria-label="Which side of the tongue">
              <span>The book gives three ways for ض:</span>
              {DAD_OPTIONS.map(([o, name]) => (
                <button key={o} aria-pressed={dadOpt === o} onClick={() => setDadOpt(o)}>{name}</button>
              ))}
            </div>
          )}
          <div className="ctrl">
            <button className="primary" onClick={() => engineRef.current.play()}>{playLabel}</button>
            <span className="status" role="status">{status}</span>
            <div className="sep" />
            <details className="set"><summary>Settings</summary>
              <div className="panel">
                <label><input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} /> Slow motion</label>
                <label><input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} /> Stop at the makhraj until I press Play again</label>
                <label><input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> Show labels</label>
                <button onClick={fullScreen}>Full screen</button>
              </div>
            </details>
          </div>
        </section>
        <aside>
          <div className="card"><div className="big"><div className="l">{letter.l}</div><div><b>{letter.mk}</b><small>{letter.pg}</small></div></div></div>
          <div className="card"><h3>Where it comes from</h3><p>{letter.en}</p><p className="ar">{letter.ar}</p></div>
          <div className="jz"><div className="ar">{letter.jar}</div><p>{letter.jen}</p></div>
          <div className="card"><h3>In the Qur&apos;an</h3><div className="ex q">{letter.ex.map((w) => <span key={w}>{w}</span>)}</div></div>
          <div className="card"><h3>Don&apos;t confuse it with</h3><p>{letter.cf}</p><p className="keys">Keys: space plays, 1–7 pick a letter, L shows or hides labels.</p></div>
        </aside>
      </main>
    </div>
  );
}
