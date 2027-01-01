const LONE_YA = /^ي[\u064B-\u0652]?$/;

/** Arabic text. The muṣḥaf font prints ي without dots when it stands alone, so the letter by itself uses the general Arabic font. */
export default function Letter({ children }) {
  return LONE_YA.test(children) ? <span className="font-arabic text-[.85em]">{children}</span> : children;
}
