// Dictionary apps we point EASI students to instead of building our own (owner, 2026-12-18).
// Store links checked 2026-12-18. Hans Wehr has no Android version.
const APPS = [
  {
    name: 'Hans Wehr', ar: 'ع', price: 'Free',
    desc: 'The standard dictionary of modern Arabic. Look words up by their root, as we do in class.',
    links: [['App Store', 'https://apps.apple.com/app/id1036801850']],
  },
  {
    name: 'Dict Box Arabic', ar: 'ق', price: 'Free, paid extras',
    desc: 'Quick English–Arabic look-ups that work offline.',
    links: [['App Store', 'https://apps.apple.com/app/id425129943'], ['Google Play', 'https://play.google.com/store/apps/details?id=com.grandsons.dictboxar']],
  },
  {
    name: 'Aratools', ar: 'ك', price: 'Paid on iPhone',
    desc: 'Type a word as you see it, with its prefixes and endings, and it finds the meaning.',
    links: [['App Store', 'https://apps.apple.com/app/id329068883'], ['Google Play', 'https://play.google.com/store/apps/details?id=com.aratools.dictionaryProd']],
  },
];

// Desktop: a card with a caption. Phone (compact): rows only; the caption sits above, like the other sections.
export default function RecommendedApps({ compact = false, className = '' }) {
  const rows = (
    <ul className="divide-y divide-[var(--mq-rule-soft)]">
      {APPS.map((a) => (
        <li key={a.name} className="flex items-start gap-3.5 py-3.5">
          <span className="flex h-10 w-10 flex-none items-center justify-center rounded-lg bg-[var(--mq-paper-tint)] font-arabic text-xl text-[var(--mq-accent)]" aria-hidden="true">{a.ar}</span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-[var(--mq-ink)]">
              {a.name}
              <span className="rounded-full bg-[var(--mq-paper-tint)] px-2 py-0.5 text-[11px] font-medium text-[var(--mq-ink-faint)]">{a.price}</span>
            </span>
            <span className="mt-0.5 block text-sm text-[var(--mq-ink-soft)]">{a.desc}</span>
            <span className="mt-2 flex flex-wrap gap-2">
              {a.links.map(([label, href]) => (
                <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={`${a.name} on ${label}`}
                  className="rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 mashq-focus">{label}</a>
              ))}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
  if (compact) {
    return (
      <>
        <p className="px-4 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-wider text-[var(--mq-ink-faint)]">Recommended apps</p>
        <div className={`border-y border-[var(--mq-rule)] bg-white px-4 ${className}`}>{rows}</div>
      </>
    );
  }
  return (
    <section className={`rounded-lg border border-[var(--mq-rule)] bg-white p-5 ${className}`}>
      <p className="text-sm font-medium text-[var(--mq-ink-faint)]">Recommended apps</p>
      <p className="mt-1.5 text-sm text-[var(--mq-ink-soft)]">Dictionaries for your Arabic study. Install one or two on your phone.</p>
      <div className="mt-1">{rows}</div>
    </section>
  );
}
