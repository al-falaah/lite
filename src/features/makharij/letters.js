// Letters in key order (1–7). Data comes unchanged from the handover JSON files.
import dad from './data/letter-dad.json';
import dal from './data/letter-dal.json';
import qaf from './data/letter-qaf.json';
import fa from './data/letter-fa.json';
import ba from './data/letter-ba.json';
import mim from './data/letter-mim.json';
import waw from './data/letter-waw.json';
import { P } from './pose';

// Letters of istiʿlāʾ (خص ضغط قظ): the back of the tongue rises toward the palate. Of these seven: ض and ق.
// `rise` is where the side view draws the arrow: x, and the tongue top at contact.
const ISTILAA = { dad: { x: 302, top: 284 }, qaf: { x: 292, top: 259 } };

export const LETTERS = [dad, dal, qaf, fa, ba, mim, waw].map((l) => ({ ...l, contact: P(l.contact), rise: ISTILAA[l.id] || null }));

// The owner's recording of each sākin syllable: drop <id>-sakin.mp3 into ./audio (see the README there).
// Only files that exist are bundled, so a letter with no recording plays nothing and makes no request.
const AUDIO = import.meta.glob('./audio/*-sakin.mp3', { eager: true, query: '?url', import: 'default' });
export const audioSrc = (id) => AUDIO[`./audio/${id}-sakin.mp3`] || null;
