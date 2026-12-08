"""
Collocation Dictionary - Qur'an layer (docs/COLLOCATIONS_PLAN.md, milestone M1).

Input:  scripts/data/quran-morphology.txt (Quranic Arabic Corpus morphology
        v0.4, mustafa0x fork - the same file scripts/buildRootIndex.js reads).
Output: data/collocations/quran/index.json
        data/collocations/quran/lemmas/<bucket>.json
(then run scripts/collocations/upload.sh to publish)

The QAC morphology has no dependency relations, so pairs are taken from
adjacent words inside one ayah, using the corpus's own tags (case, INDEF =
tanwin, DET, ADJ, CONJ, P, PASS, FAM:kana). Every pair and every example is a
real stretch of the Qur'an with its surah:ayah; nothing is typed in by hand.

Patterns (key -> relation, head first):
  obj    verb + object noun (accusative), optionally after an explicit subject
  subj   verb + subject noun (nominative; verb in 3rd-person singular form)
  mutlaq verb + accusative noun of the same root (maf'ul mutlaq)
  amod   noun + adjective (QAC tag ADJ, same case)
  idafa  noun in construct (no al-, no tanwin, no suffix) + genitive noun
  v_prep verb + preposition + noun   (object of the preposition may be a pronoun -> c = null)
  conj   noun + wa + noun, same case (binomials)
Each pair is stored under both words: the head gets `<key>`, the other word
gets `<key>_of` (e.g. salah gets obj_of -> aqama).

Standard library only. Run:  npm run build-collocations
  (or: python scripts/collocations/build_quran.py)
"""

import json
import math
import re
import shutil
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from common import register_layer

HERE = Path(__file__).resolve().parent
INPUT = HERE.parent / 'data' / 'quran-morphology.txt'
OUT_DIR = HERE.parent.parent / 'data' / 'collocations' / 'quran'

MIN_FREQ = 2          # a pair must occur at least this often
MAX_PER_PATTERN = 40  # collocates kept per lemma per pattern
MAX_EXAMPLES = 3
CONTEXT = 3           # words of context either side of the pair
BUCKETS = 64

# --- Normalisation (same rules as buildRootIndex.js / RootExplorer.jsx) -----
DIACRITICS_RE = re.compile('[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]')


def normalise(s):
    s = DIACRITICS_RE.sub('', s)
    s = re.sub('[ٱإأآ]', 'ا', s)
    s = s.replace('ى', 'ي').replace('ة', 'ه')
    return re.sub(r'[-\s]', '', s)


def plain_variant(s):
    """Uthmani spellings -> the spelling a user types (صلوٰة -> صلاة, كتٰب -> كتاب, ءامن -> آمن)."""
    s = s.replace('ىٰ', 'ى').replace('وٰ', 'ا').replace('\u0670', 'ا')
    return re.sub('ء([\u064B-\u0652]*)ا', 'آ', s)


def search_forms(s):
    out = {normalise(s), normalise(plain_variant(s))}
    out.discard('')
    return out


# Nouns that work as function words (quantifiers, adverbs of place/time).
# They would otherwise fill every idafa list (كل شيء, بعد ذلك, عند الله).
FUNCTION_NOUNS = {
    'كُلّ', 'بَعْض', 'غَيْر', 'ذُو', 'ذات', 'أَيّ', 'سِوَى', 'مِثْل', 'دُون',
    'قَبْل', 'بَعْد', 'بَيْن', 'عِند', 'لَدُن', 'لَدَى', 'مَع', 'فَوْق', 'تَحْت',
    'حَيْث', 'إِذا', 'إِذ', 'لَمّا', 'كُلَّما', 'وَراء', 'خَلْف', 'أَمام', 'حَوْل',
    'هُنالِك', 'ثَمّ', 'آن', 'أَبَدًا', 'شَطْر', 'جَمِيع', 'كِلا', 'كِلْتا', 'أَحَد',
}
NON_CONTENT_TAGS = ('PRON', 'DEM', 'REL', 'COND', 'INTG', 'T', 'LOC')
TIME_PLACE_ALLOWED = {'يَوْم'}  # tagged T but a full noun (يوم القيامة)
SPEECH_VERBS = {'قالَ'}
PERS_RE =re.compile(r'^[123][MF]?[SDP]$')


class Seg:
    __slots__ = ('text', 'pos', 'f', 'lem', 'root')

    def __init__(self, text, pos, feats):
        self.text, self.pos, self.f = text, pos, set(feats)
        self.lem = self.root = None
        for p in feats:
            if p.startswith('LEM:'):
                self.lem = p[4:]
            elif p.startswith('ROOT:'):
                self.root = p[5:]


class Word:
    def __init__(self, s, a, idx):
        self.s, self.a, self.idx = s, a, idx
        self.segs = []

    def analyse(self):
        segs = self.segs
        self.text = ''.join(g.text for g in segs)
        stem_i = next((i for i, g in enumerate(segs)
                       if g.pos in ('N', 'V') and 'PREF' not in g.f and 'SUFF' not in g.f), -1)
        stem = segs[stem_i] if stem_i >= 0 else None
        before = segs[:stem_i] if stem_i >= 0 else segs
        after = segs[stem_i + 1:] if stem_i >= 0 else []
        self.stem = stem
        self.stem_text = stem.text if stem else ''
        self.prep = next((g.lem for g in segs if g.pos == 'P' and 'P' in g.f), None)
        self.prep_first = segs[0].pos == 'P' and 'P' in segs[0].f
        self.conj = next((g.lem for g in before if 'CONJ' in g.f), None)
        self.other_prefix = any('DET' not in g.f and not (g.pos == 'P' and 'P' in g.f) and 'CONJ' not in g.f
                                for g in before)
        self.det = any('DET' in g.f for g in before)
        self.pron_suffix = any('PRON' in g.f for g in after)
        self.content = False
        self.pos = self.lem = self.root = self.case = self.pers = None
        self.indef = self.adj = self.pn = self.passive = self.kana = self.is_pron = False
        if not stem:
            return
        f = stem.f
        self.pos, self.lem, self.root = stem.pos, stem.lem, stem.root
        self.case = 'NOM' if 'NOM' in f else 'ACC' if 'ACC' in f else 'GEN' if 'GEN' in f else None
        self.indef = 'INDEF' in f
        self.adj = 'ADJ' in f
        self.pn = 'PN' in f
        self.passive = 'PASS' in f
        self.kana = any(p.startswith('FAM:') for p in f)
        self.pers = next((p for p in f if PERS_RE.match(p)), None)
        self.is_pron = 'PRON' in f
        tp = 'T' in f or 'LOC' in f
        self.content = bool(
            stem.lem
            and not any(t in f and not (tp and stem.lem in TIME_PLACE_ALLOWED) for t in NON_CONTENT_TAGS)
            and stem.lem not in FUNCTION_NOUNS
            and (stem.root or self.pn)
        )


def lem_key(w):
    return f'{w.lem}|{w.pos}'


def main():
    # --- Phase 1: read words ------------------------------------------------
    ayahs = {}  # (s, a) -> [Word]
    with open(INPUT, encoding='utf-8') as fh:
        for line in fh:
            parts = line.rstrip('\n').split('\t')
            if len(parts) < 4:
                continue
            ref, text, pos, feats = parts[:4]
            s, a, w = (int(x) for x in ref.split(':')[:3])
            words = ayahs.setdefault((s, a), [])
            while len(words) < w:
                words.append(Word(s, a, len(words)))
            words[w - 1].segs.append(Seg(text, pos, feats.split('|')))
    for words in ayahs.values():
        for w in words:
            w.analyse()

    # --- Phase 2: lemma table ----------------------------------------------
    lemmas = {}  # key -> dict(lem, pos, root, pn, freq, forms)
    prep_freq = defaultdict(int)
    for words in ayahs.values():
        for w in words:
            if w.prep:
                prep_freq[w.prep] += 1
            if not w.content:
                continue
            L = lemmas.setdefault(lem_key(w), dict(lem=w.lem, pos=w.pos, root=w.root, freq=0, forms=set()))
            L['freq'] += 1
            L['forms'] |= search_forms(w.lem) | search_forms(w.stem_text)
            if w.det:
                L['forms'] |= search_forms('ال' + w.stem_text)
            # whole word minus و/ف and preposition prefixes (يؤمنون, بالغيب -> الغيب)
            tail = ''.join(g.text for g in w.segs if not ('PREF' in g.f and 'DET' not in g.f))
            L['forms'] |= search_forms(tail)

    # --- Phase 3: extract pairs ---------------------------------------------
    pairs = {}  # (pat, head, col, prep) -> [occurrence]

    def add(pat, head, col, prep, s, a, hi, ci):
        k = (pat, lem_key(head), lem_key(col) if col else None, prep)
        pairs.setdefault(k, []).append((s, a, hi, ci))

    def plain_noun(w):
        return w is not None and w.content and w.pos == 'N' and not w.prep and not w.conj and not w.other_prefix

    def adverbial(w):
        return 'T' in w.stem.f or 'LOC' in w.stem.f  # e.g. يومًا as a time adverb

    for (s, a), words in ayahs.items():
        n = len(words)
        for i, x in enumerate(words):
            if not x.content or i + 1 >= n:
                continue
            y = words[i + 1]

            if x.pos == 'V':
                obj_at = i + 1
                # subject: verb (3rd person singular form) + nominative noun
                if plain_noun(y) and y.case == 'NOM' and not y.adj and not adverbial(y) and x.pers and re.match(r'^3[MF]?S$', x.pers):
                    add('subj', x, y, None, s, a, i, i + 1)
                    obj_at = i + 2  # VSO: the object may follow the subject
                # object / maf'ul mutlaq: accusative noun after the verb (or after its subject)
                for j in sorted({i + 1, obj_at}):
                    o = words[j] if j < n else None
                    if not plain_noun(o) or o.case != 'ACC' or o.adj or adverbial(o):
                        continue
                    if o.root and o.root == x.root:
                        add('mutlaq', x, o, None, s, a, i, j)
                        continue
                    # after قال the accusative is the quoted speech or a vocative (قال ربِّ), not an object
                    if x.kana or x.passive or o.pn or x.lem in SPEECH_VERBS:
                        continue
                    if o.indef and 'ACT_PCPL' in o.stem.f:
                        continue  # usually a hal, not an object
                    add('obj', x, o, None, s, a, i, j)
                # verb + preposition (+ noun, or pronoun -> collocate None)
                if y.prep and y.prep_first and not y.conj:
                    if y.content and y.pos == 'N':
                        add('v_prep', x, y, y.prep, s, a, i, i + 1)
                    elif y.is_pron or not y.stem:
                        add('v_prep', x, None, y.prep, s, a, i, i + 1)
                continue

            # x is a noun
            if not x.adj and y.adj and not y.prep and not y.conj and not y.other_prefix and y.case and y.case == x.case:
                add('amod', x, y, None, s, a, i, i + 1)
            if not x.det and not x.indef and not x.pron_suffix and not x.pn \
                    and plain_noun(y) and y.case == 'GEN' and not y.adj:
                add('idafa', x, y, None, s, a, i, i + 1)
            # noun + preposition is not extracted: without a parse the preposition
            # usually belongs to an earlier verb (خلق السماوات والأرض بالحق).
            if y.conj == 'و' and y.content and y.pos == 'N' and not y.prep and not y.other_prefix \
                    and y.case and y.case == x.case and not y.adj:
                add('conj', x, y, None, s, a, i, i + 1)

    # --- Phase 4: score, choose examples, assemble per-lemma entries -------
    ordered = sorted(lemmas.items(), key=lambda kv: (-kv[1]['freq'], kv[0]))
    id_of = {k: i for i, (k, _) in enumerate(ordered)}

    def log_dice(fxy, fx, fy):
        return 14 + math.log2(2 * fxy / (fx + fy))

    def snippet(o):
        s, a, hi, ci = o
        words = ayahs[(s, a)]
        lo, top = min(hi, ci), max(hi, ci)
        frm = max(0, lo - CONTEXT)
        to = min(len(words) - 1, top + CONTEXT)
        return {
            's': s, 'a': a,
            't': ' '.join(w.text for w in words[frm:to + 1]),
            'h': sorted({hi - frm, ci - frm}),
            'pre': 1 if frm > 0 else 0,
            'post': 1 if to < len(words) - 1 else 0,
        }

    def pick_examples(occ):
        srt = sorted(occ, key=lambda o: (len(ayahs[(o[0], o[1])]), o[0], o[1]))
        out, suras = [], set()
        for o in srt:  # first pass: one per surah
            if len(out) >= MAX_EXAMPLES:
                break
            if o[0] in suras:
                continue
            suras.add(o[0])
            out.append(o)
        for o in srt:
            if len(out) >= MAX_EXAMPLES:
                break
            if o not in out:
                out.append(o)
        return [snippet(o) for o in out]

    entries = {}  # id -> {'patterns': {pat: [item]}}

    def push(lid, pat, item):
        entries.setdefault(lid, {'patterns': {}})['patterns'].setdefault(pat, []).append(item)

    kept = 0
    by_pattern = defaultdict(int)
    for (pat, head, col, prep), occ in pairs.items():
        freq = len(occ)
        if freq < MIN_FREQ:
            continue
        kept += 1
        by_pattern[pat] += 1
        fy = lemmas[col]['freq'] if col else prep_freq.get(prep, freq)
        score = round(log_dice(freq, lemmas[head]['freq'], fy), 2)
        ex = pick_examples(occ)
        hid = id_of[head]
        cid = id_of[col] if col else None
        item = {'c': cid, 'score': score, 'freq': freq, 'ex': ex}
        if prep:
            item['prep'] = prep
        push(hid, pat, item)
        if cid is not None and cid != hid:
            push(cid, pat + '_of', {**item, 'c': hid})

    for e in entries.values():
        for pat, lst in e['patterns'].items():
            lst.sort(key=lambda it: (-it['score'], -it['freq']))
            e['patterns'][pat] = lst[:MAX_PER_PATTERN]

    # --- Phase 5: write ------------------------------------------------------
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    (OUT_DIR / 'lemmas').mkdir(parents=True)

    def dump(path, obj):
        path.write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        return path.stat().st_size

    shards = [{} for _ in range(BUCKETS)]
    for lid, e in entries.items():
        shards[lid % BUCKETS][str(lid)] = e
    shard_bytes = sum(dump(OUT_DIR / 'lemmas' / f'{b}.json', sh) for b, sh in enumerate(shards))

    forms, roots, lemmas_out = {}, {}, []
    for lid, (k, L) in enumerate(ordered):
        for f in sorted(L['forms']):
            forms.setdefault(f, []).append(lid)
        if L['root']:
            roots.setdefault(normalise(L['root']), []).append(lid)
        # [lemma, pos, root, freq, hasEntry]
        lemmas_out.append([L['lem'], L['pos'], L['root'] or '', L['freq'], 1 if lid in entries else 0])

    index = {
        'meta': {
            'layer': 'quran',
            'source': 'Quranic Arabic Corpus morphology v0.4 (mustafa0x fork)',
            'method': 'adjacent words within an ayah, by QAC tags; automatically extracted, not reviewed',
            'minFreq': MIN_FREQ,
            'buckets': BUCKETS,
            'lemmas': len(lemmas_out),
            'lemmasWithEntries': len(entries),
            'pairs': kept,
            'generatedAt': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        },
        'lemmas': lemmas_out,
        'forms': forms,
        'roots': roots,
    }
    index_bytes = dump(OUT_DIR / 'index.json', index)
    register_layer(OUT_DIR.parent, 'quran')

    print(f'{len(lemmas_out)} lemmas, {len(entries)} with collocations, {kept} pairs (freq >= {MIN_FREQ})')
    print('pairs by pattern:', dict(sorted(by_pattern.items())))
    print(f'index.json {index_bytes // 1024} KB, shards {shard_bytes // 1024} KB total in {BUCKETS} files')


if __name__ == '__main__':
    main()
