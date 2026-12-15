import { useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { LETTERS } from '../features/makharij/letters';
import { createSideView } from '../features/makharij/sideView';
import { createEngine } from '../features/makharij/engine';
import '../features/makharij/makharij.css';

// Port of handover/makharij-prototype.html. Build order gate 1: ض, side view only.
const ENABLED = ['dad'];
const letters = LETTERS.filter((l) => ENABLED.includes(l.id));

export default function MakharijExplorer() {
  const sideRef = useRef(null);
  const engineRef = useRef(null);
  const sideViewRef = useRef(null);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState('Press Play to see this letter move to its makhraj.');
  const [playLabel, setPlayLabel] = useState('Play');
  const [slow, setSlow] = useState(false);
  const [hold, setHold] = useState(false);
  const [labels, setLabels] = useState(true);
  const letter = letters[index];

  useEffect(() => {
    const side = createSideView(sideRef.current);
    sideViewRef.current = side;
    const engine = createEngine({ views: [side], onStatus: setStatus, onPlayLabel: setPlayLabel });
    engineRef.current = engine;
    return () => engine.destroy();
  }, []);

  useEffect(() => { engineRef.current.setLetter(letter); }, [letter]);
  useEffect(() => { engineRef.current.setSlow(slow); }, [slow]);
  useEffect(() => { engineRef.current.setHold(hold); }, [hold]);
  useEffect(() => { sideViewRef.current.showLabels(labels); }, [labels]);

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
        <section className="stage" aria-label="Animation">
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
            <div className="view">
              <svg viewBox="0 -28 360 730" role="img" aria-label="The roof of the mouth and the upper teeth seen from below" />
            </div>
          </div>
          <div className="ctrl">
            <button className="primary" onClick={() => engineRef.current.play()}>{playLabel}</button>
            <span className="status" role="status">{status}</span>
            <div className="sep" />
            <details className="set"><summary>Settings</summary>
              <div className="panel">
                <label><input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} /> Slow motion</label>
                <label><input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} /> Stop at the makhraj until I press Play again</label>
                <label><input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> Show labels</label>
              </div>
            </details>
          </div>
        </section>
        <aside />
      </main>
    </div>
  );
}
