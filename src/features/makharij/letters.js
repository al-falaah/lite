// The first seven letters come from the handover JSON files; the rest are drawn from at-Tajwīd al-Muṣawwar in
// batches (owner, 2026-12-16). Batch 1, the throat: pp. 98–100.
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
// ر with tarqīq after a kasrah (إِرْ), beside the heavy ر of أَرْ: p. 115 compares the two (owner, 2026-12-18).
import raLight from './data/letter-ra-light.json';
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
const ALL = [dad, dal, qaf, fa, ba, mim, waw, hamza, ha, ayn, hha, ghayn, kha, kaf, jim, shin, ya, lam, nun, ra, raLight, tah, ta, sad, sin, zay, zah, dhal, tha, alif, maddWaw, maddYa].map((l) => ({
  ...l, contact: P(l.contact), rise: ISTILAA[l.id] || null, second: l.second || (l.front ? 'front' : 'pal'),
}));

// The sidebar groups the letters by area, in the book's order (al-jawf to the lips), and within each area by makhraj
// (owner approved the grouping, 2026-12-17). Al-khayshūm has no letter of its own (the ghunnah is shown with م and ن).
export const GROUPS = [
  { key: 'jawf', name: 'Al-jawf', ar: 'الجَوْف', where: 'the mouth and throat', ids: ['alif', 'madd-waw', 'madd-ya'] },
  { key: 'halq', name: 'Al-ḥalq', ar: 'الحَلْق', where: 'the throat', ids: ['hamza', 'ha', 'ayn', 'hha', 'ghayn', 'kha'] },
  { key: 'lisan', name: 'Al-lisān', ar: 'اللِّسَان', where: 'the tongue', ids: ['qaf', 'kaf', 'jim', 'shin', 'ya', 'dad', 'lam', 'nun', 'ra', 'ra-light', 'tah', 'dal', 'ta', 'sad', 'sin', 'zay', 'zah', 'dhal', 'tha'],
    // The tongue's makhārij by region (owner asked for the sub-groups, 2026-12-17).
    subs: [
      { name: 'Back', ar: 'أَقْصَى اللِّسَان', ids: ['qaf', 'kaf'] },
      { name: 'Middle', ar: 'وَسَطُ اللِّسَان', ids: ['jim', 'shin', 'ya'] },
      { name: 'Side edges', ar: 'حَافَّتَا اللِّسَان', ids: ['dad', 'lam'] },
      { name: 'Tip', ar: 'طَرَفُ اللِّسَان', ids: ['nun', 'ra', 'ra-light', 'tah', 'dal', 'ta', 'sad', 'sin', 'zay', 'zah', 'dhal', 'tha'] },
    ] },
  { key: 'shafatan', name: 'Ash-shafatān', ar: 'الشَّفَتَان', where: 'the lips', ids: ['fa', 'waw', 'ba', 'mim'] },
];
const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
export const LETTERS = GROUPS.flatMap((g) => g.ids.map((id) => ({ ...byId[id], group: g.key })));
if (LETTERS.length !== ALL.length) throw new Error('Makhārij Explorer: every letter must be in one group');
GROUPS.forEach((g) => { if (g.subs && g.subs.flatMap((s) => s.ids).join() !== g.ids.join()) throw new Error(`Makhārij Explorer: ${g.key} sub-groups must list its letters in order`); });
// Index of each area's first letter, for keys 1–4.
export const GROUP_START = GROUPS.map((g) => LETTERS.findIndex((l) => l.group === g.key));

// The owner's recording of each sākin syllable: drop <id>-sakin.mp3 into ./audio (see the README there).
// Only files that exist are bundled, so a letter with no recording plays nothing and makes no request.
const AUDIO = import.meta.glob('./audio/*-sakin.mp3', { eager: true, query: '?url', import: 'default' });
export const audioSrc = (id) => AUDIO[`./audio/${id}-sakin.mp3`] || null;
