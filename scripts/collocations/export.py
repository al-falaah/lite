"""
M2/M3 steps 5-7 — score pairs, choose examples, write a parsed layer (--layer msa | classical).

Input:  scripts/data/collocations/<layer>/pairs.pkl, sentences.tsv,
        articles.jsonl (msa) or books.json (classical)
Output: data/collocations/<layer>/index.json
        data/collocations/<layer>/lemmas/<bucket>.json
(then run scripts/collocations/upload.sh to publish)

Same layout as the Qur'an layer (build_quran.py). Each example is
{ t: sentence, h: [highlighted word indexes], w: Wikipedia article title } (msa) or
{ t, h, b: index into meta.books } (classical; meta.books = [[title, author, death AH], ...]).
Scores are logDice (14 + log2(2*f(xy) / (f(x) + f(y)))).
MSA examples are from Arabic Wikipedia, CC BY-SA 4.0; classical examples are from OpenITI
(doi:10.5281/zenodo.17767721), CC BY-NC-SA 4.0, so the classical layer files carry that licence.
Both are credited on the page.
"""

import argparse
import json
import math
import pickle
import re
import shutil
import urllib.parse
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from common import add_layer_arg, layer_dir, register_layer

HERE = Path(__file__).resolve().parent
OUT_ROOT = HERE.parent.parent / 'data' / 'collocations'

META = {
    'msa': {
        'source': 'Arabic Wikipedia, via ArabicText-Large (Hugging Face Jr23xd23/ArabicText-Large)',
        'license': 'CC BY-SA 4.0',
    },
    'classical': {
        'source': 'OpenITI: a Machine-Readable Corpus of Islamicate Texts, release 2025.1.9 '
                  '(Nigst, Romanov, Savant, Seydi, Verkinderen, Hakimi), doi:10.5281/zenodo.17767721',
        'license': 'CC BY-NC-SA 4.0',
    },
}
BUCKETS = 512
MAX_PER_PATTERN = 40
MAX_EXAMPLES = 1
MIN_FORM_COUNT = 3   # surface forms seen fewer times are not indexed for search

# Cleanup found by the spot-check (docs/COLLOCATIONS_SPOTCHECK_MSA.md):
# filler verbs that pair with everything, lemmas the parser built with a
# preposition or "wa" still glued on, and other broken lemmas.
FILLER = {'كان|V', 'ليس|V'}
JUNK_STEMS = {
    # glued wa- / li- forms (the clean word exists separately)
    'ولغه', 'وعاده', 'وقوه', 'وكليه', 'وخط', 'وسيده', 'وصيد', 'ووسط', 'وطب', 'وشاعر',
    'وفاز', 'وليله', 'وكره', 'وليل', 'وابنه', 'وبث', 'وحل',
    'لجهه', 'لجزء', 'لحل', 'لسنه', 'لشب', 'لطب', 'لسد', 'لرد', 'لكره', 'لشن', 'لمره', 'لذره',
    # broken lemmas (e.g. فقا from وفقا, لد from ولد, غنين, مقلاد for مقاليد)
    'فقا', 'طوله', 'لد', 'كمل', 'محركه', 'مبار', 'غنين', 'زمم', 'وشق', 'سماوه', 'اهام',
    'اطر', 'داوون', 'مقلاد',
}
GLUED_OK = {'بذره', 'بذري', 'كاهل', 'كبد', 'باسط', 'بدين'}  # real words that start with b-/k-

# Classical layer cleanup, from docs/COLLOCATIONS_SPOTCHECK_CLASSICAL.md. Stanza is
# trained on modern Arabic; on classical prose it often swaps subject and object
# (VSO order, fronted objects), so the subject pattern is left out entirely.
CLASSICAL_DROP_PATTERNS = {'subj'}
CLASSICAL_JUNK = {
    # not words: a pronoun or prefix glued on, a plural or a broken form taken as the lemma
    'ربك|N', 'دنك|N', 'تمائه|N', 'بعمائه|N', 'هنال|N', 'قيه|N', 'نسبا|N', 'مكار|N',
    'بينات|N', 'ملكين|N', 'ذنوب|N', 'خليفاء|N', 'متقين|N', 'بطول|N', 'بطاعه|N', 'برد|N',
    'قنط|N', 'اذل|N', 'در|N', 'ترمذ|N', 'خذ|N', 'سلكه|N',
    'رجج|V', 'تقنط|V', 'غمد|V', 'ساقي|V', 'خذ|V', 'اصبر|V', 'روين|V', 'اقم|V', 'ذوق|V',
    'مني|V', 'تدخل|V', 'فمات|V', 'راه|V', 'اتكم|V', 'مندول|N', 'ربه|N', 'عباد|N',
    # يعني glosses ("يعني الجنة") and edition numbering ("رقم ...")
    'عني|V', 'رقم|N',
}
# formulas read as a verb's object: عز وجل، سبحان الله
CLASSICAL_NOT_OBJ = {'عز|N', 'سبحان|N'}
# adverbial time words the parser reads as objects (مات سنة كذا، أقام مدة)
CLASSICAL_TIME = {'سنه|N', 'مده|N', 'يوم|N', 'ليله|N', 'شهر|N', 'ساعه|N', 'حين|N', 'زمان|N', 'دهر|N'}
# regnal titles: الملك العادل، الملك الكامل ... are names, not collocations
REGNAL = {'عادل', 'كامل', 'ناصر', 'ظاهر', 'صالح', 'مويد', 'مؤيد', 'اشرف', 'افضل', 'منصور', 'معظم',
          'مظفر', 'سعيد', 'اوحد', 'مغيث', 'عزيز', 'مسعود', 'امجد', 'جواد', 'زاهر', 'حافظ'}
# lemmas the parser vowels wrongly, with the right vowelling
CLASSICAL_DISPLAY = {
    'مغفره|N': 'مَغفِرَة', 'مؤمن|N': 'مُؤمِن', 'سكره|N': 'سَكرَة', 'جزع|N': 'جَزَع',
    'ظلم|V': 'ظَلَم', 'توبه|N': 'تَوبَة', 'ملاك|N': 'مَلَك', 'اليم|A': 'أَلِيم',
    'زاكاه|N': 'زَكَاة', 'شوال|N': 'شَوَّال', 'مسند|N': 'مُسنَد', 'سل|N': 'سَلّ',
    'موصل|A': 'مُوصِل', 'مرسل|N': 'مُرسَل', 'تائب|N': 'تَائِب',
}
# example sentences with edition markup left over, citation apparatus or a verse line
BAD_EXAMPLE = re.compile(r'\(\s*\)|\[\s*/?\s*\]|«\s*»|\{\s*\}|\.\.\.|…|[A-Za-z0-9٠-٩]|رقم|'
                         r'الطبعة|حقوق الطبع|دار الكتب|المحقق|تحقيق')


def is_junk(k, lemma_freq):
    """A lemma the parser got wrong: on the junk list, or bi-/ka- glued to a far commoner word."""
    stem = k.split('|')[0]
    if stem in JUNK_STEMS:
        return True
    if stem[:1] in ('ب', 'ك') and len(stem) >= 3 and stem not in GLUED_OK:
        rest = stem[1:]
        if rest.startswith('ال') and len(rest) > 3:
            rest = rest[2:]
        return any(lemma_freq.get(f'{rest}|{p}', 0) >= 20 * lemma_freq[k] for p in ('N', 'V', 'A'))
    return False


def main():
    ap = argparse.ArgumentParser()
    add_layer_arg(ap)
    layer = ap.parse_args().layer
    DATA, OUT = layer_dir(layer), OUT_ROOT / layer

    with open(DATA / 'pairs.pkl', 'rb') as fh:
        d = pickle.load(fh)
    lemma_freq, pairs = d['lemma_freq'], d['pairs']

    def keep(pat, hk, ck):
        if ck == hk or hk in FILLER or ck in FILLER:
            return False
        # قام is intransitive: its "objects" are the parser reading قام بـX with
        # the bi- glued on (بضخ، برش، بدور); the real قام بـ pairs are under v_prep.
        if pat == 'obj' and hk == 'قام|V':
            return False
        if layer == 'classical':
            if pat in CLASSICAL_DROP_PATTERNS or hk in CLASSICAL_JUNK or ck in CLASSICAL_JUNK:
                return False
            if pat == 'obj' and (ck in CLASSICAL_NOT_OBJ or ck in CLASSICAL_TIME or hk == 'قال|V'):
                return False
            if hk == 'ملك|N' and pat in ('amod', 'idafa') and ck and ck.split('|')[0] in REGNAL:
                return False
            if pat == 'conj' and 'ابن|N' in (hk, ck):  # name fragments: «… وابن فلان»
                return False
        return not (is_junk(hk, lemma_freq) or (ck and is_junk(ck, lemma_freq)))

    before = len(pairs)
    pairs = {p: v for p, v in pairs.items() if keep(p[0], p[1], p[2])}
    print(f'dropped {before - len(pairs):,} pairs (self, filler verb or broken lemma)')

    # lemmas that take part in at least one kept pair
    used = set()
    for (pat, hk, ck, prep) in pairs:
        used.add(hk)
        if ck:
            used.add(ck)
    ordered = sorted(used, key=lambda k: (-lemma_freq[k], k))
    id_of = {k: i for i, k in enumerate(ordered)}

    # classical: read every candidate, so a clean one can be chosen (see pick())
    n_read = None if layer == 'classical' else MAX_EXAMPLES
    need = {c[1] for _, (_, cands) in pairs.items() for c in cands[:n_read]}
    text_of, aid_of = {}, {}
    with open(DATA / 'sentences.tsv', encoding='utf-8') as fh:
        for line in fh:
            sid, aid, text = line.rstrip('\n').split('\t', 2)
            if int(sid) in need:
                text_of[int(sid)] = text
                aid_of[int(sid)] = aid
    aids = set(aid_of.values())
    title_of, book_no, books_out = {}, {}, []
    if layer == 'msa':
        with open(DATA / 'articles.jsonl', encoding='utf-8') as fh:
            for line in fh:
                a = json.loads(line)
                if a['aid'] in aids:
                    url = a['url']
                    title_of[a['aid']] = urllib.parse.unquote(url.split('/wiki/', 1)[-1]) if '/wiki/' in url else ''
    else:
        books = json.loads((DATA / 'books.json').read_text(encoding='utf-8'))
        for uri in sorted({a.split('#', 1)[0] for a in aids}, key=lambda u: (books[u][2], u)):
            book_no[uri] = len(books_out)
            books_out.append(books[uri][:3])

    def source(aid):
        if layer == 'msa':
            return {'w': title_of.get(aid, '')}
        return {'b': book_no[aid.split('#', 1)[0]]}

    def log_dice(fxy, fx, fy):
        return 14 + math.log2(2 * fxy / (fx + fy))

    entries = {}

    def push(lid, pat, item):
        entries.setdefault(lid, {'patterns': {}})['patterns'].setdefault(pat, []).append(item)

    by_pattern = defaultdict(int)
    for (pat, hk, ck, prep), (freq, cands) in pairs.items():
        by_pattern[pat] += 1
        fy = lemma_freq[ck] if ck else d['prep_freq'].get(prep, freq)
        score = round(log_dice(freq, lemma_freq[hk], fy), 2)
        if layer == 'classical':
            # candidates come best-first; skip ones with markup residue or apparatus
            cands = [c for c in cands if not BAD_EXAMPLE.search(text_of[c[1]])] or cands
        ex = []
        for _, sid, hws, dws in cands[:MAX_EXAMPLES]:
            ex.append({'t': text_of[sid], 'h': sorted({hws, dws}), **source(aid_of[sid])})
        hid = id_of[hk]
        cid = id_of[ck] if ck else None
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

    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / 'lemmas').mkdir(parents=True)

    def dump(path, obj):
        path.write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        return path.stat().st_size

    shards = [{} for _ in range(BUCKETS)]
    for lid, e in entries.items():
        shards[lid % BUCKETS][str(lid)] = e
    shard_bytes = sum(dump(OUT / 'lemmas' / f'{b}.json', sh) for b, sh in enumerate(shards))

    forms = {}
    lemmas_out = []
    for lid, k in enumerate(ordered):
        norm, cls = k.split('|')
        keys = {norm} | {f for f, n in d['surface'].get(k, {}).items() if n >= MIN_FORM_COUNT}
        for f in sorted(keys):
            forms.setdefault(f, []).append(lid)
        shown = (CLASSICAL_DISPLAY.get(k) if layer == 'classical' else None) or d['lemma_display'][k]
        lemmas_out.append([shown, cls, '', lemma_freq[k], 1 if lid in entries else 0])

    index = {
        'meta': {
            'layer': layer,
            **META[layer],
            'parser': 'Stanza Arabic UD pipeline',
            'method': 'dependency relations from an automatic parse; automatically extracted, not reviewed',
            'minFreq': d['meta']['minFreq'],
            'words': d['meta']['words'],
            'sentences': d['meta']['sentences'],
            'buckets': BUCKETS,
            'lemmas': len(lemmas_out),
            'lemmasWithEntries': len(entries),
            'pairs': len(pairs),
            'generatedAt': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        },
        'lemmas': lemmas_out,
        'forms': forms,
        'roots': {},
    }
    if layer == 'classical':
        index['meta']['books'] = books_out
    index_bytes = dump(OUT / 'index.json', index)
    register_layer(OUT.parent, layer)
    print(f"{d['meta']['words']:,} words parsed; {len(lemmas_out)} lemmas, {len(pairs)} pairs")
    print('pairs by pattern:', dict(sorted(by_pattern.items())))
    print(f'index.json {index_bytes // 1024} KB, shards {shard_bytes // 1024} KB in {BUCKETS} files')


if __name__ == '__main__':
    main()
