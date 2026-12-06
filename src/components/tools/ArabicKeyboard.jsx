import { useEffect, useRef, useState } from 'react';
import { Keyboard, Delete, X } from 'lucide-react';

// On-screen Arabic keyboard for the tools' search boxes. While it is open, the
// physical keyboard also types Arabic in the standard Arabic (101) layout, so a
// computer without an Arabic layout installed can still type: Q → ض, Shift+Q → fatḥa.
//
// Props: inputRef (the <input>), value, onChange(newValue), onEnter() optional.
// The on/off choice is remembered across tools. When on, the keys show only while
// the user is typing: they appear when the search box gets focus and hide on a
// search or a tap elsewhere (e.g. on a result), so they never cover the results.
// Not shown on phones, which have their own Arabic keyboard.

const c = (n) => String.fromCharCode(n);
const FATHA = c(0x064e), DAMMA = c(0x064f), KASRA = c(0x0650), SUKUN = c(0x0652), SHADDA = c(0x0651);
const FATHATAN = c(0x064b), DAMMATAN = c(0x064c), KASRATAN = c(0x064d);

// Rows in physical order (left to right on the keyboard), as on an Arabic 101 keyboard.
const ROWS = [
  ['ذ', 'ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج', 'د'],
  ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط'],
  ['ئ', 'ء', 'ؤ', 'ر', 'لا', 'ى', 'ة', 'و', 'ز', 'ظ'],
];
const EXTRA = ['أ', 'إ', 'آ', 'ٱ'];
const MARKS = [
  [FATHA, 'fatḥa'], [DAMMA, 'ḍamma'], [KASRA, 'kasra'], [SUKUN, 'sukūn'], [SHADDA, 'shadda'],
  [FATHATAN, 'tanwīn fatḥ'], [DAMMATAN, 'tanwīn ḍamm'], [KASRATAN, 'tanwīn kasr'],
];

// KeyboardEvent.code → Arabic, for the physical-keyboard mapping.
const CODE_MAP = {
  Backquote: 'ذ', KeyQ: 'ض', KeyW: 'ص', KeyE: 'ث', KeyR: 'ق', KeyT: 'ف', KeyY: 'غ', KeyU: 'ع',
  KeyI: 'ه', KeyO: 'خ', KeyP: 'ح', BracketLeft: 'ج', BracketRight: 'د',
  KeyA: 'ش', KeyS: 'س', KeyD: 'ي', KeyF: 'ب', KeyG: 'ل', KeyH: 'ا', KeyJ: 'ت', KeyK: 'ن',
  KeyL: 'م', Semicolon: 'ك', Quote: 'ط',
  KeyZ: 'ئ', KeyX: 'ء', KeyC: 'ؤ', KeyV: 'ر', KeyB: 'لا', KeyN: 'ى', KeyM: 'ة',
  Comma: 'و', Period: 'ز', Slash: 'ظ',
};
const SHIFT_MAP = {
  Backquote: SHADDA, KeyQ: FATHA, KeyW: FATHATAN, KeyE: DAMMA, KeyR: DAMMATAN,
  KeyA: KASRA, KeyS: KASRATAN, KeyX: SUKUN,
  KeyT: 'لإ', KeyY: 'إ', KeyG: 'لأ', KeyH: 'أ', KeyB: 'لآ', KeyN: 'آ',
  KeyK: '،', Slash: '؟',
};

const STORE = 'tools.arabicKeyboard';
const ARABIC_CHAR = new RegExp(`[${c(0x0600)}-${c(0x06ff)}]`);

function insertAt(input, value, text) {
  const start = input?.selectionStart ?? value.length;
  const end = input?.selectionEnd ?? value.length;
  return { next: value.slice(0, start) + text + value.slice(end), caret: start + text.length };
}

export default function ArabicKeyboard({ inputRef, value, onChange, onEnter }) {
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(STORE) === '1'; } catch { return false; }
  });
  const [shown, setShown] = useState(false); // keys on screen right now
  const visible = open && shown;
  const panel = useRef(null);
  const chip = useRef(null);
  const toggle = () => {
    setOpen((o) => {
      try { localStorage.setItem(STORE, o ? '0' : '1'); } catch { /* private mode */ }
      return !o;
    });
    setShown(!open);
  };
  const search = () => {
    setShown(false);
    onEnter?.();
  };

  // Show on focus; hide on submit or on a tap outside the keys, the box and the toggle.
  useEffect(() => {
    const el = inputRef.current;
    if (!open || !el) return undefined;
    const onFocus = () => setShown(true);
    const onSubmit = () => setShown(false);
    const onDown = (e) => {
      if ([panel.current, chip.current, el].some((n) => n && n.contains(e.target))) return;
      setShown(false);
    };
    el.addEventListener('focus', onFocus);
    el.addEventListener('click', onFocus);
    el.form?.addEventListener('submit', onSubmit);
    document.addEventListener('pointerdown', onDown);
    return () => {
      el.removeEventListener('focus', onFocus);
      el.removeEventListener('click', onFocus);
      el.form?.removeEventListener('submit', onSubmit);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open, inputRef]);

  const apply = (next, caret) => {
    onChange(next);
    const el = inputRef.current;
    if (el && document.activeElement === el) {
      requestAnimationFrame(() => el.setSelectionRange(caret, caret));
    }
  };
  const type = (text) => {
    const { next, caret } = insertAt(inputRef.current, value, text);
    apply(next, caret);
  };
  const backspace = () => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    if (start !== end) apply(value.slice(0, start) + value.slice(end), start);
    else if (start > 0) apply(value.slice(0, start - 1) + value.slice(start), start - 1);
  };

  // Physical keyboard → Arabic while the panel is open.
  useEffect(() => {
    const el = inputRef.current;
    if (!open || !el) return undefined;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const ch = (e.shiftKey ? SHIFT_MAP : CODE_MAP)[e.code];
      if (!ch) return;
      // Only remap Latin input; an Arabic system layout already types Arabic.
      if (e.key && ARABIC_CHAR.test(e.key)) return;
      e.preventDefault();
      const { next, caret } = insertAt(el, el.value, ch);
      onChange(next);
      requestAnimationFrame(() => el.setSelectionRange(caret, caret));
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  }, [open, inputRef, onChange]);

  // Keys keep focus in the input on desktop and do not pop up the phone keyboard.
  const keep = (e) => e.preventDefault();
  const key = 'h-10 sm:h-11 min-w-0 flex-1 rounded-md bg-white border border-gray-200 shadow-sm text-lg sm:text-xl text-gray-900 font-arabic active:bg-wine-50 sm:hover:bg-wine-50 sm:hover:border-wine-200 transition-colors';

  return (
    <div className="mt-2 hidden sm:block">
      <button
        ref={chip}
        type="button"
        onClick={toggle}
        aria-expanded={visible}
        className={`inline-flex items-center gap-1.5 text-xs sm:text-sm rounded-full px-3 py-1 border transition-colors ${
          open ? 'border-wine-300 bg-wine-50 text-wine-700' : 'border-gray-200 text-gray-600 hover:text-wine-700 hover:border-wine-200'
        }`}
      >
        <Keyboard className="h-4 w-4" />
        <span className="font-arabic" lang="ar">لوحة المفاتيح</span>
        <span>(Arabic keyboard)</span>
      </button>

      {visible && (
        <div
          ref={panel}
          className="mt-2 rounded-lg border border-gray-200 bg-gray-100 p-2 space-y-1.5 select-none"
          role="group"
          aria-label="Arabic keyboard"
        >
          <p className="hidden sm:block text-[11px] text-gray-500 px-1">
            Your keyboard now types Arabic in this layout. Shift + Q W E R A S X ~ for the ḥarakāt.
          </p>
          {ROWS.map((row, r) => (
            <div key={r} className="flex gap-1" dir="ltr">
              {row.map((k) => (
                <button key={k} type="button" onPointerDown={keep} onClick={() => type(k)} className={key} lang="ar">{k}</button>
              ))}
              {r === 0 && (
                <button type="button" onPointerDown={keep} onClick={backspace} aria-label="Backspace" className={`${key} flex items-center justify-center max-w-[3.5rem]`}>
                  <Delete className="h-5 w-5 text-gray-600" />
                </button>
              )}
            </div>
          ))}
          <div className="flex gap-1" dir="ltr">
            {EXTRA.map((k) => (
              <button key={k} type="button" onPointerDown={keep} onClick={() => type(k)} className={key} lang="ar">{k}</button>
            ))}
            {MARKS.map(([m, name]) => (
              <button key={name} type="button" onPointerDown={keep} onClick={() => type(m)} title={name} aria-label={name} className={key} lang="ar">
                {'ـ' + m}
              </button>
            ))}
          </div>
          <div className="flex gap-1" dir="ltr">
            <button type="button" onPointerDown={keep} onClick={toggle} aria-label="Close keyboard" className={`${key} flex items-center justify-center max-w-[3.5rem]`}>
              <X className="h-5 w-5 text-gray-500" />
            </button>
            <button type="button" onPointerDown={keep} onClick={() => type(' ')} className={`${key} flex-[5] text-sm text-gray-500 font-sans`}>
              space
            </button>
            {onEnter && (
              <button type="button" onPointerDown={keep} onClick={search} className={`${key} max-w-[6rem] !bg-wine-600 !border-wine-600 text-white text-sm font-sans sm:hover:!bg-wine-700`}>
                Search
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
