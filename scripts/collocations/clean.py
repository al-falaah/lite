"""
M2 step 2 — split articles into clean sentences.

Input:  scripts/data/collocations/<layer>/articles.jsonl
Output: scripts/data/collocations/<layer>/sentences.tsv   (sid \t aid \t sentence)

Keeps sentences of 6-60 words that are at least 85% Arabic letters (of all
letters), drops exact duplicates (after removing diacritics/punctuation).
Standard library only.
"""

import argparse
import hashlib
import json
import re
from pathlib import Path

from common import add_layer_arg, layer_dir

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / 'data' / 'collocations' / 'msa'

SPLIT_RE = re.compile(r'(?<=[.!?؟؛])\s+|\n+')
ARABIC_LETTER = re.compile('[ء-يٱ-ۓ]')
ANY_LETTER = re.compile(r'[^\W\d_]')
DIAC = re.compile('[\u064B-\u065F\u0670\u0640]')
NON_WORD = re.compile(r'[^\w\s]')
MIN_WORDS, MAX_WORDS = 6, 60


def main():
    global DATA
    ap = argparse.ArgumentParser()
    add_layer_arg(ap)
    DATA = layer_dir(ap.parse_args().layer)
    seen = set()
    n_in = n_out = 0
    with open(DATA / 'articles.jsonl', encoding='utf-8') as fh, \
            open(DATA / 'sentences.tsv', 'w', encoding='utf-8') as out:
        for line in fh:
            art = json.loads(line)
            for raw in SPLIT_RE.split(art['text']):
                s = ' '.join(raw.replace('\t', ' ').split())
                if not s:
                    continue
                n_in += 1
                words = s.split()
                if not (MIN_WORDS <= len(words) <= MAX_WORDS):
                    continue
                letters = len(ANY_LETTER.findall(s))
                if letters == 0 or len(ARABIC_LETTER.findall(s)) / letters < 0.85:
                    continue
                key = hashlib.md5(NON_WORD.sub('', DIAC.sub('', s)).encode('utf-8')).digest()
                if key in seen:
                    continue
                seen.add(key)
                out.write(f'{n_out}\t{art["aid"]}\t{s}\n')
                n_out += 1
    print(f'{n_in:,} sentence candidates -> {n_out:,} kept -> {DATA / "sentences.tsv"}')


if __name__ == '__main__':
    main()
