"""
M2 step 1 — fetch an MSA sample (docs/COLLOCATIONS_PLAN.md).

Downloads parquet shards of ArabicText-Large (Hugging Face Jr23xd23/ArabicText-Large)
into scripts/data/collocations/msa/raw/ and writes a seeded random sample of whole
articles, up to --words words, to scripts/data/collocations/msa/articles.jsonl:
    {"aid": "<shard>:<row>", "url": "...", "text": "..."}

Run with the venv:  scripts/collocations/.venv/Scripts/python scripts/collocations/fetch_corpus.py --words 25000000
"""

import argparse
import json
import random
import urllib.request
from pathlib import Path

import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / 'data' / 'collocations' / 'msa'
RAW = DATA / 'raw'
REPO = 'https://huggingface.co/datasets/Jr23xd23/ArabicText-Large/resolve/main/data'
SHARDS = [f'train-{i:05d}-of-00006.parquet' for i in range(6)]


def download(name):
    dest = RAW / name
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    tmp = dest.with_suffix('.part')
    print(f'downloading {name} ...', flush=True)
    req = urllib.request.Request(f'{REPO}/{name}', headers={'User-Agent': 'collocations-build/1.0'})
    with urllib.request.urlopen(req) as r, open(tmp, 'wb') as fh:
        while chunk := r.read(1 << 20):
            fh.write(chunk)
    tmp.rename(dest)
    return dest


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--words', type=int, default=25_000_000)
    ap.add_argument('--shards', type=int, default=2, help='how many shards to sample from')
    ap.add_argument('--seed', type=int, default=20261205)
    args = ap.parse_args()

    RAW.mkdir(parents=True, exist_ok=True)
    rows = []  # (shard, row, url, text)
    for name in SHARDS[:args.shards]:
        table = pq.read_table(download(name))
        cols = table.column_names
        print(f'{name}: {table.num_rows} rows, columns {cols}', flush=True)
        texts = table.column('text').to_pylist()
        urls = table.column('url').to_pylist() if 'url' in cols else [''] * len(texts)
        rows += [(name[6:11], i, u or '', t or '') for i, (u, t) in enumerate(zip(urls, texts))]

    random.Random(args.seed).shuffle(rows)
    total = kept = 0
    with open(DATA / 'articles.jsonl', 'w', encoding='utf-8') as out:
        for shard, i, url, text in rows:
            if total >= args.words:
                break
            n = len(text.split())
            if n < 20:
                continue
            out.write(json.dumps({'aid': f'{shard}:{i}', 'url': url, 'text': text}, ensure_ascii=False) + '\n')
            total += n
            kept += 1
    print(f'wrote {kept} articles, {total:,} words -> {DATA / "articles.jsonl"}')


if __name__ == '__main__':
    main()
