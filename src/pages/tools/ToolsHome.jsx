import ToolSeo from '../../components/tools/ToolSeo';
import { Link } from 'react-router-dom';
const TOOLS = [
  {
    path: '/tools/examples',
    title: 'Shawaahid (شواهد)',
    description: "Qur'anic Examples Finder — Search for any tajweed or grammar topic and see real Qur'anic examples with scholar-annotated references.",
    status: 'live',
  },
  {
    path: '/tools/roots',
    title: 'Tasreef (تصريف)',
    description: "Root Word Explorer — Enter any Arabic word or root letters to explore its morphology — root, pattern, derived forms, and every Qur'anic occurrence.",
    status: 'live',
  },
  {
    path: '/tools/collocations',
    title: 'Muʿjam al-Mutalāzimāt (معجم المتلازمات)',
    description: "Collocation Dictionary — Search a word and see the words it combines with in the Qur'an: verbs and objects, nouns and adjectives, iḍāfah, verbs and prepositions, each with its āyah.",
  },
  {
    path: '/tools/arabiyyah',
    title: 'Arabiyyah Workbench (نحو)',
    description: "Pick a grammar topic and find Qur'anic verses that demonstrate it — then tap any word to explore its root and its qirāʾāt (variant readings).",
    status: 'live',
  },
  {
    path: '/tools/pages',
    title: 'Safha (صفحة)',
    description: "Qur'an Page Insights — Scholar-curated benefits and lessons from every page of the Qur'an (604 pages), with English translation.",
    status: 'live',
  },
  {
    path: '/tools/hadith',
    title: 'Mawsūʿah (موسوعة)',
    description: "Hadith Encyclopedia — Search and read authentic Prophetic hadith in 70+ languages, each with its grade, source, explanation and benefits beside the original Arabic.",
  },
  {
    path: '/tools/meaning-match',
    title: 'Meaning Match',
    description: "Comprehension drill — read an āyah's meaning in your own language (76 translations) and pick the Arabic it translates, or the reverse. From Juz ʿAmma to the whole Qur'an.",
  },
  {
    path: '/tools/lens',
    title: "Translator's Lens",
    description: "One āyah, several translations side by side — see where translators choose different words and read their footnotes, then tap the Arabic for each word's root.",
  },
  {
    path: '/tools/listen',
    title: 'Listen to the Meaning',
    description: "Hear each āyah recited, then its meaning spoken in your language (13 languages) — āyah by āyah through a sūrah. A memorisation companion for every family.",
  },
  {
    path: '/tools/tajweed-test',
    title: 'Tajweed Test Runner (اختبار)',
    description: "Run a live tajweed quiz for your class. Pick topics, add students, project the number grid — students take turns picking, you score on the fly, and you get a printable leaderboard at the end.",
    status: 'live',
  },
];

function ToolsHome() {
  return (
    <>
      <ToolSeo
        path="/tools"
        title="Free Qur'anic Learning Tools | The FastTrack Madrasah"
        name="Qur'anic Learning Tools"
        description="Free tools for studying tajweed, Arabic grammar, Qur'anic morphology and hadith — Shawaahid (examples finder), Tasreef (root explorer), Arabiyyah Workbench, Safha (page insights), and Mawsūʿah (hadith encyclopedia)."
      />
      {/* Header — matches Blog page pattern (dark band + diagonal seam) */}
      <div className="bg-wine-900 text-white py-16 md:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold mb-4 tracking-tight">
            Learning Tools
          </h1>
          <p className="text-lg md:text-xl text-wine-200 max-w-2xl">
            Free tools for studying the Qur'an and hadith — tajwīd, Arabic grammar and roots, the meanings
            in your own language, and authentic hadith in over 70 languages.
          </p>
        </div>
      </div>

      {/* Diagonal seam out of the header */}
      {/* Tools list */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {TOOLS.map((tool) => (
            <Link
              key={tool.path}
              to={tool.path}
              className="block bg-white rounded-lg border border-gray-200 p-5 hover:border-wine-300 hover:shadow-sm transition-all"
            >
              <h2 className="font-semibold text-gray-900 mb-1">{tool.title}</h2>
              <p className="text-sm text-gray-600">{tool.description}</p>
              <span className="text-wine-600 text-sm font-medium mt-3 inline-block">
                Open &rarr;
              </span>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}

export default ToolsHome;
