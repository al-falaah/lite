// Letters in key order (1–7 first). The first seven come from the handover JSON files; the rest are
// drawn from at-Tajwīd al-Muṣawwar in batches (owner, 2026-12-16). Batch 1, the throat: pp. 98–100.
// Batch 2, the back and middle of the tongue: pp. 102–106.
import dad from './data/letter-dad.json';
import dal from './data/letter-dal.json';
import qaf from './data/letter-qaf.json';
import fa from './data/letter-fa.json';
import ba from './data/letter-ba.json';
import mim from './data/letter-mim.json';
import waw from './data/letter-waw.json';
import hamza from './data/letter-hamza.json';
import ha from './data/letter-ha.json';
import ayn from './data/letter-ayn.json';
import hha from './data/letter-hha.json';
import ghayn from './data/letter-ghayn.json';
import kha from './data/letter-kha.json';
import kaf from './data/letter-kaf.json';
import jim from './data/letter-jim.json';
import shin from './data/letter-shin.json';
import ya from './data/letter-ya.json';
import { P } from './pose';

// Letters of istiʿlāʾ (خص ضغط قظ): the back of the tongue rises toward the palate. Of these seven: ض and ق.
// `rise` is where the side view draws the arrow: x, and the tongue top at contact.
const ISTILAA = { dad: { x: 302, top: 284 }, qaf: { x: 292, top: 259 }, ghayn: { x: 300, top: 273 }, kha: { x: 296, top: 266 } };

// second: which picture sits beside the side view: the palate and tongue, the lips from the front,
// the vocal folds from above, or none (the book has no second picture for that letter).
export const LETTERS = [dad, dal, qaf, fa, ba, mim, waw, hamza, ha, ayn, hha, ghayn, kha, kaf, jim, shin, ya].map((l) => ({
  ...l, contact: P(l.contact), rise: ISTILAA[l.id] || null, second: l.second || (l.front ? 'front' : 'pal'),
}));

// The owner's recording of each sākin syllable: drop <id>-sakin.mp3 into ./audio (see the README there).
// Only files that exist are bundled, so a letter with no recording plays nothing and makes no request.
const AUDIO = import.meta.glob('./audio/*-sakin.mp3', { eager: true, query: '?url', import: 'default' });
export const audioSrc = (id) => AUDIO[`./audio/${id}-sakin.mp3`] || null;
