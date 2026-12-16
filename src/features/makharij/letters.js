// Letters in key order (1–7 first). The first seven come from the handover JSON files; the rest are
// drawn from at-Tajwīd al-Muṣawwar in batches (owner, 2026-12-16). Batch 1, the throat: pp. 98–100.
// Batch 2, the back and middle of the tongue: pp. 102–106. Batch 3, the tip of the tongue: pp. 109–118.
// Batch 4, the madd letters from al-jawf: pp. 89–96.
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
import lam from './data/letter-lam.json';
import nun from './data/letter-nun.json';
import ra from './data/letter-ra.json';
import tah from './data/letter-tah.json';
import ta from './data/letter-ta.json';
import sad from './data/letter-sad.json';
import sin from './data/letter-sin.json';
import zay from './data/letter-zay.json';
import zah from './data/letter-zah.json';
import dhal from './data/letter-dhal.json';
import tha from './data/letter-tha.json';
import alif from './data/letter-alif.json';
import maddWaw from './data/letter-madd-waw.json';
import maddYa from './data/letter-madd-ya.json';
import { P } from './pose';

// Letters of istiʿlāʾ (خص ضغط قظ): the back of the tongue rises toward the palate. Drawn for ض ق غ خ ط ص ظ.
// `rise` is where the side view draws the arrow: x, and the tongue top at contact.
const ISTILAA = { dad: { x: 302, top: 284 }, qaf: { x: 292, top: 259 }, ghayn: { x: 300, top: 273 }, kha: { x: 296, top: 266 },
  tah: { x: 290, top: 262 }, sad: { x: 290, top: 263 }, zah: { x: 290, top: 264 } };

// second: which picture sits beside the side view: the palate and tongue, the lips from the front,
// the vocal folds from above, or none (the book has no second picture for that letter).
export const LETTERS = [dad, dal, qaf, fa, ba, mim, waw, hamza, ha, ayn, hha, ghayn, kha, kaf, jim, shin, ya, lam, nun, ra, tah, ta, sad, sin, zay, zah, dhal, tha, alif, maddWaw, maddYa].map((l) => ({
  ...l, contact: P(l.contact), rise: ISTILAA[l.id] || null, second: l.second || (l.front ? 'front' : 'pal'),
}));

// The owner's recording of each sākin syllable: drop <id>-sakin.mp3 into ./audio (see the README there).
// Only files that exist are bundled, so a letter with no recording plays nothing and makes no request.
const AUDIO = import.meta.glob('./audio/*-sakin.mp3', { eager: true, query: '?url', import: 'default' });
export const audioSrc = (id) => AUDIO[`./audio/${id}-sakin.mp3`] || null;
