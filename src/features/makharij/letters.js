// Letters in key order (1–7). Data comes unchanged from the handover JSON files.
import dad from './data/letter-dad.json';
import dal from './data/letter-dal.json';
import qaf from './data/letter-qaf.json';
import fa from './data/letter-fa.json';
import ba from './data/letter-ba.json';
import mim from './data/letter-mim.json';
import waw from './data/letter-waw.json';
import { P } from './pose';

export const LETTERS = [dad, dal, qaf, fa, ba, mim, waw].map((l) => ({ ...l, contact: P(l.contact) }));

// Slot for the owner's recording of each sākin syllable. A missing file plays nothing.
export const audioSrc = (id) => `/audio/makharij/${id}-sakin.mp3`;
