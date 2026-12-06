"""
M2 step 4 — turn dependency arcs into (lemma, pattern, collocate) pairs.

Input:  scripts/data/collocations/<layer>/conllu/*.conllu   (from parse.py)
        scripts/data/collocations/<layer>/sentences.tsv
Output: scripts/data/collocations/<layer>/pairs.pkl

Two passes: pass 1 counts lemmas and pairs; pass 2 collects example candidates only
for pairs that reach --min-freq. Only finished shards are read, so this can run while
parse.py is still working.

UD relations used (Stanza Arabic, PADT scheme):
  subj    VERB <-nsubj / nsubj:pass- NOUN
  obj     VERB <-obj- NOUN
  amod    NOUN <-amod- ADJ
  idafa   NOUN <-nmod- NOUN, the dependent has no preposition (case) child
  v_prep  VERB <-obl / obl:arg- NOUN|PRON with a case (ADP) child -> preposition recorded
  n_prep  NOUN <-nmod- NOUN with a case (ADP) child -> preposition recorded
  conj    NOUN <-conj- NOUN whose cc child is و
Proper nouns (PROPN, and X, which Stanza uses for many names) are not used.
"""

import argparse
import pickle
from collections import Counter, defaultdict
from pathlib import Path

from common import ARABIC_WORD_RE, FUNCTION_NOUNS, add_layer_arg, layer_dir, normalise, strip_diacritics

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / 'data' / 'collocations' / 'msa'
POS_CLASS = {'NOUN': 'N', 'ADJ': 'A', 'VERB': 'V'}
MAX_CANDIDATES = 8


def read_sentences(paths):
    """Yield (sid, words) where words = [dict(id, form, lemma, upos, feats, head, deprel, ws)]."""
    for p in paths:
        sid, words = None, []
        with open(p, encoding='utf-8') as fh:
            for line in fh:
                line = line.rstrip('\n')
                if line.startswith('# sid = '):
                    sid = int(line[8:])
                elif not line:
                    if words:
                        yield sid, words
                    sid, words = None, []
                elif not line.startswith('#'):
                    c = line.split('\t')
                    if '-' in c[0] or '.' in c[0]:
                        continue
                    words.append({'id': int(c[0]), 'form': c[1], 'lemma': c[2], 'upos': c[3],
                                  'feats': c[5], 'head': int(c[6]), 'deprel': c[7],
                                  'ws': int(c[9][3:]) if c[9].startswith('ws=') else 0})
            if words:
                yield sid, words


def lemma_key(w):
    cls = POS_CLASS.get(w['upos'])
    if not cls:
        return None
    norm = normalise(w['lemma'])
    if len(norm) < 2 or not ARABIC_WORD_RE.match(norm) or norm in FUNCTION_NOUNS:
        return None
    return f'{norm}|{cls}'


def pairs_in(words):
    """Yield (pattern, head_key, col_key_or_None, prep, head_ws, dep_ws)."""
    by_id = {w['id']: w for w in words}
    kids = defaultdict(list)
    for w in words:
        kids[w['head']].append(w)
    for d in words:
        h = by_id.get(d['head'])
        if not h:
            continue
        rel = d['deprel']
        hk = lemma_key(h)
        if not hk:
            continue
        case = next((k for k in kids[d['id']] if k['deprel'] == 'case' and k['upos'] == 'ADP'), None)
        prep = strip_diacritics(case['lemma']) if case else None
        dk = lemma_key(d)
        hu, du = h['upos'], d['upos']
        if hu == 'VERB':
            if rel in ('nsubj', 'nsubj:pass') and du == 'NOUN' and dk:
                yield 'subj', hk, dk, None, h['ws'], d['ws']
            elif rel == 'obj' and du == 'NOUN' and dk and not case:
                yield 'obj', hk, dk, None, h['ws'], d['ws']
            elif rel in ('obl', 'obl:arg') and prep:
                if du == 'NOUN' and dk:
                    yield 'v_prep', hk, dk, prep, h['ws'], d['ws']
                elif du == 'PRON':
                    yield 'v_prep', hk, None, prep, h['ws'], d['ws']
        elif hu == 'NOUN':
            if rel == 'amod' and du == 'ADJ' and dk:
                yield 'amod', hk, dk, None, h['ws'], d['ws']
            elif rel == 'nmod' and du == 'NOUN' and dk:
                if prep:
                    yield 'n_prep', hk, dk, prep, h['ws'], d['ws']
                else:
                    yield 'idafa', hk, dk, None, h['ws'], d['ws']
            elif rel == 'conj' and du == 'NOUN' and dk:
                cc = next((k for k in kids[d['id']] if k['deprel'] == 'cc'), None)
                if cc and strip_diacritics(cc['lemma']) == 'و':
                    yield 'conj', hk, dk, None, h['ws'], d['ws']


def main():
    global DATA
    ap = argparse.ArgumentParser()
    ap.add_argument('--min-freq', type=int, default=5)
    add_layer_arg(ap)
    args = ap.parse_args()
    DATA = layer_dir(args.layer)

    shards = sorted(p for p in (DATA / 'conllu').glob('*.conllu'))
    print(f'{len(shards)} parsed shards', flush=True)

    # sentence lengths and sources, for picking examples
    # Classical: sentences from excluded works, or with the altered salawat,
    # are skipped (see fetch_classical.EXCLUDE_WORKS); the parse is kept as is.
    skip = set()
    if args.layer == 'classical':
        from fetch_classical import ALTERED_SALAWAT, excluded_work
    sent_len, sent_aid = {}, {}
    with open(DATA / 'sentences.tsv', encoding='utf-8') as fh:
        for line in fh:
            sid, aid, text = line.rstrip('\n').split('\t', 2)
            if args.layer == 'classical' and (excluded_work(aid) or ALTERED_SALAWAT.search(text)):
                skip.add(int(sid))
                continue
            sent_len[int(sid)] = len(text.split())
            sent_aid[int(sid)] = aid
    if skip:
        print(f'skipping {len(skip):,} sentences (excluded works / altered salawat)', flush=True)

    def read_kept(paths):
        return ((sid, words) for sid, words in read_sentences(paths) if sid not in skip)

    # pass 1: counts
    lemma_freq = Counter()
    lemma_forms = defaultdict(Counter)   # key -> vowelled lemma spellings
    surface = defaultdict(Counter)       # key -> normalised surface forms
    prep_freq = Counter()
    pair_freq = Counter()
    n_sent = n_words = 0
    for sid, words in read_kept(shards):
        n_sent += 1
        n_words += sent_len.get(sid, 0)
        for w in words:
            k = lemma_key(w)
            if k:
                lemma_freq[k] += 1
                lemma_forms[k][w['lemma']] += 1
                surface[k][normalise(w['form'])] += 1
            if w['deprel'] == 'case' and w['upos'] == 'ADP':
                prep_freq[strip_diacritics(w['lemma'])] += 1
        for pat, hk, ck, prep, _, _ in pairs_in(words):
            pair_freq[(pat, hk, ck, prep)] += 1
    keep = {p for p, n in pair_freq.items() if n >= args.min_freq}
    print(f'pass 1: {n_sent:,} sentences, {n_words:,} words, {len(lemma_freq):,} lemmas, '
          f'{len(pair_freq):,} pairs, {len(keep):,} with freq >= {args.min_freq}', flush=True)

    # pass 2: example candidates (prefer 8-25 words, then shorter), one per article at most
    cands = defaultdict(list)  # pair -> [(rank, sid, hws, dws)]
    for sid, words in read_kept(shards):
        n = sent_len.get(sid, 99)
        rank = (0 if 8 <= n <= 25 else 1, n)
        for pat, hk, ck, prep, hws, dws in pairs_in(words):
            p = (pat, hk, ck, prep)
            if p not in keep:
                continue
            lst = cands[p]
            if any(sent_aid.get(s) == sent_aid.get(sid) for _, s, _, _ in lst):
                continue
            lst.append((rank, sid, hws, dws))
            if len(lst) > MAX_CANDIDATES:
                lst.sort()
                lst.pop()

    out = {
        'meta': {'sentences': n_sent, 'words': n_words, 'shards': len(shards), 'minFreq': args.min_freq},
        'lemma_freq': dict(lemma_freq),
        'lemma_display': {k: c.most_common(1)[0][0] for k, c in lemma_forms.items()},
        'surface': {k: dict(c) for k, c in surface.items()},
        'prep_freq': dict(prep_freq),
        'pairs': {p: (pair_freq[p], sorted(cands[p])) for p in keep},
    }
    with open(DATA / 'pairs.pkl', 'wb') as fh:
        pickle.dump(out, fh)
    print(f'wrote {DATA / "pairs.pkl"}')


if __name__ == '__main__':
    main()
