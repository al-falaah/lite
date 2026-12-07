import ToolSeo from '../../components/tools/ToolSeo';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { TOOLS } from '../../components/tools/toolRegistry';
import { BetaBadge, ToolIcon } from '../../components/tools/ToolTitle';

function ToolsHome() {
  return (
    <>
      <ToolSeo
        path="/tools"
        title="Free Qur'anic Learning Tools | The FastTrack Madrasah"
        name="Qur'anic Learning Tools"
        description="Free tools for tajweed, Arabic grammar, Qur'anic roots, an Arabic collocation dictionary, translations and hadith, from The FastTrack Madrasah."
      />

      <header className="bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-5 sm:pt-12 sm:pb-10">
          <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-gray-900">Learning Tools</h1>
          <p className="mt-1 sm:mt-2 text-sm sm:text-base text-gray-500">Free tools for the Qur&apos;an, Arabic and hadith.</p>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-8">
        {/* Phones: one list */}
        <ul className="sm:hidden rounded-xl bg-white border border-gray-200 divide-y divide-gray-100 overflow-hidden">
          {TOOLS.map((t) => (
            <li key={t.path}>
              <Link to={t.path} className="flex items-center gap-3 px-3.5 py-3 active:bg-gray-50">
                <ToolIcon tool={t} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[15px] font-medium text-gray-900">{t.name}</span>
                    {t.beta && <BetaBadge />}
                  </span>
                  <span className="block truncate text-[13px] text-gray-500">{t.kind}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-gray-300" />
              </Link>
            </li>
          ))}
        </ul>

        {/* Tablet and desktop: grid */}
        <div className="hidden sm:grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TOOLS.map((t) => (
            <Link
              key={t.path}
              to={t.path}
              className="group flex flex-col rounded-xl border border-gray-200 bg-white p-5 hover:border-gray-300 hover:bg-gray-50/60 transition-colors"
            >
              <ToolIcon tool={t} />
              <h2 className="mt-4 font-semibold text-gray-900 leading-tight">
                {t.name}
                {t.beta && <BetaBadge className="ml-2 align-middle" />}
              </h2>
              <p className="text-sm text-gray-500">
                {t.ar && <bdi dir="rtl" lang="ar" className="font-arabic text-base text-gray-700">{t.ar}</bdi>}
                {t.ar && <span className="mx-1.5 text-gray-300">·</span>}
                {t.kind}
              </p>
              <p className="mt-3 text-sm text-gray-600 flex-1">{t.blurb}</p>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}

export default ToolsHome;
