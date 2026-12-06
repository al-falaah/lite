"""
M3 step 1: choose and extract the classical sample from OpenITI (docs/COLLOCATIONS_PLAN.md).

Source: OpenITI release 2025.1.9 (Zenodo, doi:10.5281/zenodo.17767721), CC BY-NC-SA 4.0.
Download into scripts/data/collocations/classical/ first:
    OpenITI_metadata_2025-1-9.tsv  -> metadata.tsv
    OpenITI_data_2025-1-9.zip

Selection (agreed with the user):
  - Arabic, not uncorrected OCR, author died by 1000 AH;
  - of a book's versions, the one with the most sentence punctuation; books with
    under one sentence mark per MIN_PUNCT words are skipped (many JK texts have
    none, so they cannot be split into sentences);
  - prose genres: tafsir, hadith commentaries (sharh + hadith tags), adab/balagha, sira, history;
  - no poetry and no fiqh.
Each genre gets an equal share of --words. Books are taken in a seeded random
order; from each book a random set of paragraphs up to --per-book words, kept in
book order.

Output: scripts/data/collocations/classical/articles.jsonl, one line per paragraph:
    {"aid": "<version_uri>#<paragraph no.>", "book": "<version_uri>", "text": "..."}
        scripts/data/collocations/classical/books.json  {version_uri: [title_ar, author_ar, death AH, genre]}

Run with the venv:
    scripts/collocations/.venv/Scripts/python scripts/collocations/fetch_classical.py
"""

import argparse
import csv
import json
import random
import re
import zipfile
from collections import defaultdict

from common import layer_dir

DATA = layer_dir('classical')
ZIP = DATA / 'OpenITI_data_2025-1-9.zip'
MAX_DEATH = 1000
GENRES = ['TAFSIR', 'SHARH_HADITH', 'ADAB', 'SIRA', 'TARIKH']
EXCLUDE = {'_SHICR', '_FIQH'}
MIN_PUNCT = 40
SENT_MARK = re.compile('[.!?؟؛]')

# Left out at the user's request: Shi'i works (OpenITI's _SHICI tag misses most
# of them), Sunni works whose digitised edition changed the salawat to
# "عليه وآله", so their examples would misquote the author, and garbled OCR
# texts. OpenITI book ids. extract.py applies this list, so no re-parse is needed.
EXCLUDE_WORKS = {
    # Shi'i works
    '0548IbnHasanTabarsi.IclamWara', '0700IbnYusufIbnJabar.NahjIman',
    '0436SharifMurtada.TanzihAnbiya', '0406SharifRadi.HaqaiqTawil',
    '0573IbnHibatAllahQutbDinRawandi.FiqhQuran', '0148AbuHamzaThumali.Tafsir',
    '0362AbuFarajIsbahani.MaqatilTalibiyyin', '0656IbnAbiHadid.SharhNahjBalagha',
    '0656IbnAbiHadid.RawdaMukhtara', '0656IbnAbiHadid.FalakDair', '0709IbnTiqtaqa.FakhriFiAdab',
    # altered editions
    '0795IbnRajabHanbali.TakhwifMinNar', '0310IbnAhmadDulabi.Dhariyya',
    # OCR-garbled digitisations, though not flagged as OCR in the metadata
    # (misread letters, '!' for lost characters; found in the spot-check)
    '0544QadiCiyad.Shifa', '0751IbnQayyimJawziyya.RisalaIlaAhadIkhwan',
}
# Any remaining sentence with the altered salawat is dropped too (extract.py).
ALTERED_SALAWAT = re.compile('عليهم? ?و ?آله')


def excluded_work(uri):
    """True for a version or book URI of an excluded work."""
    return '.'.join(uri.split('.')[:2]) in EXCLUDE_WORKS

# OpenITI mARkdown: inline page markers (PageV01P023), milestones (ms12), and
# other ASCII markup; Arabic text is kept as is.
PAGE_RE = re.compile(r'PageV\w+P\d+|\bms\d+\b|@\w*@|#\S*')
ASCII_RUN = re.compile(r'[A-Za-z0-9_|$~%#@*]+')
SPACES = re.compile(r'\s+')


def genre_of(tags):
    if '_SHARH' in tags and '_HADITH' in tags:
        return 'SHARH_HADITH'
    if tags & EXCLUDE:
        return None
    for g, t in (('TAFSIR', '_TAFSIR'), ('ADAB', '_ADAB'), ('ADAB', '_BALAGHA'),
                 ('SIRA', '_SIRA'), ('TARIKH', '_TARIKH')):
        if t in tags:
            return g
    return None


def load_candidates():
    """One entry per book (genre and names from its primary version) with all its usable versions."""
    csv.field_size_limit(10 ** 9)
    versions = defaultdict(list)
    with open(DATA / 'metadata.tsv', encoding='utf-8') as fh:
        for r in csv.DictReader(fh, delimiter='\t'):
            if r['language'] == 'ara' and r['uncorrected_OCR'] == 'False':
                versions[r['book']].append(r)
    books = []
    for vs in versions.values():
        pri = next((r for r in vs if r['status'] == 'pri'), None)
        if not pri:
            continue
        try:
            died = int(pri['date'])
        except ValueError:
            continue
        g = genre_of(set(pri['tags'].split(' :: ')))
        if g and died <= MAX_DEATH and not excluded_work(pri['book']):
            books.append({'book': pri['book'], 'versions': sorted(r['version_uri'] for r in vs),
                          'genre': g, 'died': died,
                          'title': pri['title_ar'].split(' :: ')[0].strip(),
                          'author': pri['author_ar'].split(' :: ')[0].strip()})
    return books


def punct_rate(paras):
    words = sum(len(p.split()) for p in paras)
    return sum(len(SENT_MARK.findall(p)) for p in paras) / words if words else 0


def paragraphs(raw):
    """Prose paragraphs of an OpenITI mARkdown text: '# ' starts a paragraph, '~~'
    continues it. Headings (### ...), poetry (lines with %~%) and the header are skipped."""
    body = raw.split('#META#Header#End#', 1)[-1]
    out, cur = [], None
    for line in body.splitlines():
        if line.startswith('~~') and cur is not None:
            cur.append(line[2:])
            continue
        if cur:
            out.append(' '.join(cur))
        cur = None
        if line.startswith('# ') and not line.startswith('# |'):
            cur = [line[2:]]
    if cur:
        out.append(' '.join(cur))
    clean = []
    for p in out:
        if '%' in p:  # poetry: hemistichs are separated by % (or %~%)
            continue
        p = SPACES.sub(' ', ASCII_RUN.sub(' ', PAGE_RE.sub(' ', p))).strip()
        if p:
            clean.append(p)
    return clean


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--words', type=int, default=25_000_000)
    ap.add_argument('--per-book', type=int, default=150_000)
    ap.add_argument('--seed', type=int, default=20261206)
    args = ap.parse_args()

    rng = random.Random(args.seed)
    by_genre = defaultdict(list)
    for b in load_candidates():
        by_genre[b['genre']].append(b)
    budget = args.words // len(GENRES)

    zf = zipfile.ZipFile(ZIP)
    member = {}
    for name in zf.namelist():
        base = name.rsplit('/', 1)[-1]
        uri = base.split('.')
        if len(uri) >= 3:
            member.setdefault('.'.join(uri[:3]), name)

    books_out, total, skipped = {}, 0, 0
    with open(DATA / 'articles.jsonl', 'w', encoding='utf-8') as out:
        for g in GENRES:
            cand = sorted(by_genre[g], key=lambda b: b['book'])
            rng.shuffle(cand)
            got = 0
            for b in cand:
                if got >= budget:
                    break
                best = (0, None, None)
                for uri in b['versions']:
                    name = member.get(uri)
                    if not name:
                        continue
                    paras = paragraphs(zf.read(name).decode('utf-8', errors='replace'))
                    rate = punct_rate(paras)
                    if rate > best[0]:
                        best = (rate, uri, paras)
                rate, uri, paras = best
                if rate * MIN_PUNCT < 1:
                    skipped += 1
                    continue
                idx = list(range(len(paras)))
                rng.shuffle(idx)
                take, n = [], 0
                for i in idx:
                    if n >= min(args.per_book, budget - got):
                        break
                    take.append(i)
                    n += len(paras[i].split())
                for i in sorted(take):
                    out.write(json.dumps({'aid': f'{uri}#{i}', 'book': uri, 'text': paras[i]},
                                         ensure_ascii=False) + '\n')
                if take:
                    books_out[uri] = [b['title'], b['author'], b['died'], g]
                    got += n
            print(f'{g}: {got:,} words from {sum(1 for v in books_out.values() if v[3] == g)} books', flush=True)
            total += got
    (DATA / 'books.json').write_text(json.dumps(books_out, ensure_ascii=False, indent=0), encoding='utf-8')
    print(f'wrote {total:,} words from {len(books_out)} books ({skipped} skipped: too little punctuation) '
          f'-> {DATA / "articles.jsonl"}')


if __name__ == '__main__':
    main()
