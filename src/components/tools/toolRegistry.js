import {
  Quote, Sprout, Link2, Layers, BookOpen, Library, Shuffle, Glasses, Headphones, ListChecks, LayoutGrid,
} from 'lucide-react';

// One entry per tool: the tools home list, each tool's title block (ToolTitle)
// and the mobile app bar (ToolsLayout) all read from here.
export const TOOLS = [
  {
    path: '/tools/examples', name: 'Shawaahid', ar: 'شواهد', kind: "Qur'anic Examples Finder", icon: Quote,
    blurb: "Qur'anic examples for tajweed and grammar topics.",
  },
  {
    path: '/tools/roots', name: 'Tasreef', ar: 'تصريف', kind: 'Root Word Explorer', icon: Sprout,
    blurb: "A word's root, pattern and every Qur'anic occurrence.",
  },
  {
    path: '/tools/collocations', name: 'Muʿjam al-Mutalāzimāt', ar: 'معجم المتلازمات', kind: 'Collocation Dictionary',
    icon: Link2, beta: true,
    blurb: "Words that go together, with real examples.",
  },
  {
    path: '/tools/arabiyyah', name: 'Arabiyyah Workbench', ar: 'نحو', kind: 'Grammar in the Qur\'an', icon: Layers,
    blurb: "Āyāt that show each grammar topic.",
  },
  {
    path: '/tools/pages', name: 'Safha', ar: 'صفحة', kind: "Qur'an Page Insights", icon: BookOpen,
    blurb: "Benefits and lessons from each page of the Qur'an.",
  },
  {
    path: '/tools/hadith', name: 'Mawsūʿah', ar: 'موسوعة', kind: 'Hadith Encyclopedia', icon: Library,
    blurb: "Authentic hadith in 70+ languages, with grade and explanation.",
  },
  {
    path: '/tools/letter-match', name: 'Letter Match', ar: 'حروف', kind: 'Reading Game', icon: LayoutGrid,
    blurb: "Learn to read letters, signs and words quickly.",
  },
  {
    path: '/tools/meaning-match', name: 'Meaning Match', kind: 'Comprehension Drill', icon: Shuffle,
    blurb: "Match an āyah to its meaning.",
  },
  {
    path: '/tools/lens', name: "Translator's Lens", kind: 'Translation Comparison', icon: Glasses,
    blurb: "One āyah in several translations, side by side.",
  },
  {
    path: '/tools/listen', name: 'Listen to the Meaning', kind: 'Recitation with Meaning', icon: Headphones,
    blurb: "Each āyah recited, then its meaning read aloud.",
  },
  {
    path: '/tools/tajweed-test', name: 'Tajweed Test Runner', ar: 'اختبار', kind: 'Classroom Quiz', icon: ListChecks,
    blurb: "A live tajweed quiz for your class.",
  },
];

export function toolFor(pathname) {
  return TOOLS.find((t) => pathname === t.path || pathname.startsWith(`${t.path}/`)) || null;
}
