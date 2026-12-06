"""Shared helpers for the collocation pipeline (normalisation must match RootExplorer / Collocations.jsx)."""

import re

# Arabic diacritics, dagger alif, Qur'anic marks, tatweel — written with chr() so no invisible
# characters end up in the source file.
_DIAC_CLASS = '[' + chr(0x064B) + '-' + chr(0x065F) + chr(0x0670) + chr(0x06D6) + '-' + chr(0x06ED) + chr(0x0640) + ']'
DIACRITICS_RE = re.compile(_DIAC_CLASS)
ARABIC_WORD_RE = re.compile('^[' + chr(0x0621) + '-' + chr(0x064A) + chr(0x0671) + '-' + chr(0x06D3) + ']+$')


def strip_diacritics(s):
    return DIACRITICS_RE.sub('', s)


def normalise(s):
    s = strip_diacritics(s)
    s = re.sub('[ٱإأآ]', 'ا', s)
    s = s.replace('ى', 'ي').replace('ة', 'ه')
    return re.sub(r'[-\s]', '', s)


# Nouns that work as function words; compared after normalise().
FUNCTION_NOUNS = {normalise(w) for w in [
    'كل', 'بعض', 'غير', 'ذو', 'ذات', 'أي', 'سوى', 'مثل', 'دون', 'قبل', 'بعد', 'بين', 'عند',
    'لدن', 'لدى', 'مع', 'فوق', 'تحت', 'حيث', 'إذا', 'إذ', 'لما', 'كلما', 'وراء', 'خلف', 'أمام',
    'حول', 'ثم', 'آن', 'أبدا', 'جميع', 'كلا', 'كلتا', 'أحد', 'خلال', 'عبر', 'ضد', 'نحو', 'إثر',
    'عدة', 'عدد', 'العديد', 'عديد', 'نفس', 'ذلك', 'هذا', 'أول', 'آخر', 'ثان', 'ثاني', 'منذ',
    'حين', 'حتى', 'أكثر', 'أقل', 'معظم', 'أغلب', 'بقية', 'سائر', 'كثير', 'قليل',
    'مدى', 'أثناء', 'لدي', 'حوالي',
]}


def register_layer(out_root, key):
    """Add `key` to <out_root>/layers.json (the list of built layers the page offers)."""
    import json
    order = ['quran', 'msa', 'classical']
    path = out_root / 'layers.json'
    layers = json.loads(path.read_text(encoding='utf-8')) if path.exists() else []
    if key not in layers:
        layers.append(key)
    layers.sort(key=lambda k: order.index(k) if k in order else len(order))
    path.write_text(json.dumps(layers), encoding='utf-8')


LAYER_NAMES = ('msa', 'classical')


def layer_dir(layer):
    """scripts/data/collocations/<layer>/ — working files for a parsed-corpus layer."""
    from pathlib import Path
    return Path(__file__).resolve().parent.parent / 'data' / 'collocations' / layer


def add_layer_arg(ap):
    ap.add_argument('--layer', choices=LAYER_NAMES, default='msa', help='which corpus layer (default msa)')
