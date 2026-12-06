"""
Quality step 2 of docs/COLLOCATIONS_PLAN.md — a review sheet for 50 high-frequency words.

Reads a built layer (default: msa) from public/content/collocations/<layer>/ and writes
docs/COLLOCATIONS_SPOTCHECK_<LAYER>.md: for each word, its top collocations per pattern with
one example, and a [ ] box per pair. A reviewer ticks [x] for a correct pair and writes
[-] for a wrong one, checking against a printed collocation dictionary. Then:

    python scripts/collocations/spotcheck.py --score docs/COLLOCATIONS_SPOTCHECK_MSA.md

prints the precision (correct / marked).
"""

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import normalise  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent
WORDS = [
    # nouns
    'قرار', 'حرب', 'علم', 'أمر', 'قلب', 'طريق', 'دور', 'حكومة', 'نظام', 'تاريخ',
    'مشكلة', 'فرصة', 'خطر', 'سياسة', 'اقتصاد', 'مجتمع', 'لغة', 'ثقافة', 'تعليم', 'صحة',
    'حياة', 'عمل', 'سلطة', 'قوة', 'أرض', 'ماء', 'بحث', 'دراسة', 'نتيجة', 'أهمية',
    'علاقة', 'حق', 'قانون', 'رأي', 'فكرة',
    # verbs
    'اتخذ', 'لعب', 'حصل', 'أدى', 'شارك', 'أعلن', 'قام', 'بدأ', 'وقع', 'حقق',
    # adjectives
    'كبير', 'جديد', 'مهم', 'رئيسي', 'عربي',
]
# Classical layer: frequent words of classical prose (tafsir, hadith commentary, adab, sira, history).
WORDS_CLASSICAL = [
    # nouns
    'علم', 'أمر', 'قلب', 'صلاة', 'حديث', 'عذاب', 'رسول', 'كتاب', 'نار', 'أرض',
    'يوم', 'ماء', 'دين', 'حق', 'قول', 'رجل', 'قوم', 'مال', 'دم', 'نعمة',
    'عين', 'يد', 'خير', 'شر', 'حرب', 'سيف', 'ملك', 'طريق', 'رحمة', 'ذنب',
    'توبة', 'صبر', 'جنة', 'موت', 'سنة',
    # verbs
    'قال', 'روى', 'ذكر', 'أخرج', 'سمع', 'أقام', 'أنزل', 'خرج', 'دخل', 'أمر',
    # adjectives
    'عظيم', 'شديد', 'صحيح', 'كريم', 'أليم',
]
PATTERN_NAMES = {
    'subj': 'verb + subject', 'obj': 'verb + object', 'v_prep': 'verb + preposition',
    'amod': 'noun + adjective', 'idafa': 'iḍāfah (word first)', 'idafa_of': 'iḍāfah (word second)',
    'n_prep': 'noun + preposition', 'obj_of': 'as object of', 'subj_of': 'as subject of',
    'v_prep_of': 'verb + prep + word', 'n_prep_of': 'noun + prep + word', 'amod_of': 'as adjective of',
    'conj': 'word and …', 'conj_of': '… and word', 'mutlaq': 'maf\'ūl muṭlaq', 'mutlaq_of': 'as maf\'ūl muṭlaq of',
}
TOP = 5


def build(layer):
    words = WORDS_CLASSICAL if layer == 'classical' else WORDS
    base = ROOT / 'public' / 'content' / 'collocations' / layer
    idx = json.loads((base / 'index.json').read_text(encoding='utf-8'))
    L = idx['lemmas']
    shards = {}
    out = [f'# Collocation spot-check — {layer} layer', '',
           f'Generated from `{base.relative_to(ROOT).as_posix()}` ({idx["meta"]["pairs"]:,} pairs, '
           f'min. frequency {idx["meta"]["minFreq"]}).', '',
           'Mark each pair: `[x]` correct collocation, `[-]` wrong (parser error, not a real collocation).',
           'Leave `[ ]` if unsure. Then run `spotcheck.py --score <this file>`.', '']
    missing = []
    seen = set()
    for n, word in enumerate(words):
        ids = [i for i in idx['forms'].get(normalise(word), []) if L[i][4]]
        # classical list: nouns, then verbs (أمر appears in both), then adjectives
        want = None
        if layer == 'classical':
            want = 'N' if n < 35 else 'V' if n < 45 else 'A'
        ids = [i for i in ids if i not in seen and (want is None or L[i][1] == want)] or ids
        if not ids:
            missing.append(word)
            continue
        lid = max(ids, key=lambda i: (normalise(L[i][0]) == normalise(word), L[i][3]))
        seen.add(lid)
        b = lid % idx['meta']['buckets']
        if b not in shards:
            shards[b] = json.loads((base / 'lemmas' / f'{b}.json').read_text(encoding='utf-8'))
        entry = shards[b][str(lid)]
        out += [f'## {L[lid][0]} ({word}) — {L[lid][1]}, {L[lid][3]:,}×', '']
        for pat, items in entry['patterns'].items():
            out.append(f'**{PATTERN_NAMES.get(pat, pat)}**')
            for it in items[:TOP]:
                col = L[it['c']][0] if it['c'] is not None else '(pronoun)'
                prep = f" {it['prep']}" if it.get('prep') else ''
                ex = it['ex'][0]['t'] if it['ex'] else ''
                out.append(f"- [ ] {col}{prep} — {it['freq']}× — _{ex}_")
            out.append('')
    if missing:
        out += ['## Not found', '', ', '.join(missing), '']
    dest = ROOT / 'docs' / f'COLLOCATIONS_SPOTCHECK_{layer.upper()}.md'
    dest.write_text('\n'.join(out), encoding='utf-8')
    print(f'wrote {dest} ({len(words) - len(missing)} words found, {len(missing)} missing)')


def score(path):
    text = Path(path).read_text(encoding='utf-8')
    good = len(re.findall(r'^- \[x\]', text, re.M | re.I))
    bad = len(re.findall(r'^- \[-\]', text, re.M))
    open_ = len(re.findall(r'^- \[ \]', text, re.M))
    marked = good + bad
    print(f'correct {good}, wrong {bad}, unmarked {open_}')
    if marked:
        print(f'precision {good / marked:.1%} over {marked} marked pairs')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--layer', default='msa')
    ap.add_argument('--score')
    a = ap.parse_args()
    score(a.score) if a.score else build(a.layer)
