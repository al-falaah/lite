"""
M2 step 3 — parse sentences with Stanza (Arabic UD: tokenize, mwt, pos, lemma, depparse).

Input:  scripts/data/collocations/<layer>/sentences.tsv   (sid \t aid \t sentence)
Output: scripts/data/collocations/<layer>/conllu/<shard>.conllu   (SHARD_SIZE sentences each)

Resumable: finished shards are skipped, a shard is written to .part and renamed when
complete. Several processes can share the work with --start/--step, e.g. two processes:
    parse.py --start 0 --step 2      and      parse.py --start 1 --step 2

Each sentence block starts with `# sid = N` and `# text = ...`. Each word line is a
CoNLL-U word line; MISC holds `ws=K`, the index of the whitespace-separated token of
the original sentence that the word comes from (used to highlight examples).

Run with the venv:  scripts/collocations/.venv/Scripts/python scripts/collocations/parse.py
"""

import argparse
import bisect
import re
import sys
import time
from pathlib import Path

import stanza

from common import add_layer_arg, layer_dir

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / 'data' / 'collocations' / 'msa'
OUT = DATA / 'conllu'
SHARD_SIZE = 2000
BATCH = 200  # sentences per Stanza call


def load_sentences():
    rows = []
    with open(DATA / 'sentences.tsv', encoding='utf-8') as fh:
        for line in fh:
            sid, _aid, text = line.rstrip('\n').split('\t', 2)
            rows.append((int(sid), text))
    return rows


def ws_starts(text):
    return [m.start() for m in re.finditer(r'\S+', text)]


def parse_batch(nlp, batch):
    """Parse a list of (sid, text); returns CoNLL-U text. Falls back to one-by-one if
    Stanza does not return exactly one sentence per input line."""
    doc_text = '\n\n'.join(t for _, t in batch)
    doc = nlp(doc_text)
    if len(doc.sentences) != len(batch):
        if len(batch) == 1:
            return ''  # skip a sentence Stanza splits or drops
        return ''.join(parse_batch(nlp, [b]) for b in batch)
    out = []
    offset = 0
    for (sid, text), sent in zip(batch, doc.sentences):
        starts = ws_starts(text)
        out.append(f'# sid = {sid}\n# text = {text}\n')
        for tok in sent.tokens:
            rel = tok.start_char - offset
            ws = max(0, bisect.bisect_right(starts, rel) - 1)
            for w in tok.words:
                feats = w.feats or '_'
                out.append('\t'.join([
                    str(w.id), w.text, w.lemma or '_', w.upos or '_', w.xpos or '_',
                    feats, str(w.head), w.deprel or '_', '_', f'ws={ws}',
                ]) + '\n')
        out.append('\n')
        offset += len(text) + 2
    return ''.join(out)


def keep_awake():
    """On Windows, ask the OS not to idle-sleep while this process runs (a laptop in
    Modern Standby otherwise stops the parse). Closing the lid still sleeps."""
    if sys.platform == 'win32':
        import ctypes
        ES_CONTINUOUS, ES_SYSTEM_REQUIRED = 0x80000000, 0x00000001
        ctypes.windll.kernel32.SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED)


def main():
    global DATA, OUT
    keep_awake()
    ap = argparse.ArgumentParser()
    ap.add_argument('--start', type=int, default=0, help='first shard index')
    ap.add_argument('--step', type=int, default=1, help='process every Nth shard')
    ap.add_argument('--max-shards', type=int, default=0, help='stop after this many shards (0 = all)')
    ap.add_argument('--threads', type=int, default=0, help='torch threads (0 = default)')
    add_layer_arg(ap)
    args = ap.parse_args()
    DATA = layer_dir(args.layer)
    OUT = DATA / 'conllu'

    if args.threads:
        import torch
        torch.set_num_threads(args.threads)

    rows = load_sentences()
    n_shards = (len(rows) + SHARD_SIZE - 1) // SHARD_SIZE
    OUT.mkdir(parents=True, exist_ok=True)
    todo = [i for i in range(args.start, n_shards, args.step) if not (OUT / f'{i:05d}.conllu').exists()]
    if args.max_shards:
        todo = todo[:args.max_shards]
    print(f'{len(rows):,} sentences, {n_shards} shards, {len(todo)} to do', flush=True)
    if not todo:
        return

    try:
        stanza.download('ar', processors='tokenize,mwt,pos,lemma,depparse', verbose=False)
    except OSError as e:
        # Two processes starting together race on Stanza's resources.json; the model
        # is already on disk after the first run, so carry on.
        print(f'stanza.download skipped ({e.__class__.__name__}); using the cached model', flush=True)
    nlp =stanza.Pipeline('ar', processors='tokenize,mwt,pos,lemma,depparse',
                          tokenize_no_ssplit=True, use_gpu=False, verbose=False,
                          download_method=None)

    for k, shard in enumerate(todo, 1):
        t0 = time.time()
        part = rows[shard * SHARD_SIZE:(shard + 1) * SHARD_SIZE]
        dest = OUT / f'{shard:05d}.conllu'
        tmp = dest.with_suffix('.part')
        words = 0
        with open(tmp, 'w', encoding='utf-8') as fh:
            for i in range(0, len(part), BATCH):
                batch = part[i:i + BATCH]
                fh.write(parse_batch(nlp, batch))
                words += sum(len(t.split()) for _, t in batch)
        tmp.replace(dest)
        dt = time.time() - t0
        print(f'shard {shard:05d} done: {len(part)} sentences, {words:,} words in {dt:.0f}s '
              f'({words / dt:.0f} words/s) [{k}/{len(todo)}]', flush=True)


if __name__ == '__main__':
    sys.exit(main())
