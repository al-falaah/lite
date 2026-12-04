import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, ArrowLeft, Heart } from 'lucide-react';
import SupportCard from './SupportCard';
import { DONATION_LINK } from '../../utils/donation';

function ToolsLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const isHome = location.pathname === '/tools';
  // In-app Back — essential in the installed app (no browser Back on iOS).
  // Steps back through the tool's own history (searches, roots, topics…); if
  // this page was opened directly (no in-app history), goes to the tools home.
  const canGoBack = location.key !== 'default';
  const goBack = () => (canGoBack ? navigate(-1) : navigate('/tools'));

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      {/* Nav — matches Blog/main app pattern */}
      <nav className="bg-white border-b border-gray-200 sticky top-0 z-50 backdrop-blur-sm bg-white/95">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            {!isHome && (
              <button
                type="button"
                onClick={goBack}
                aria-label="Back"
                className="-ml-2 h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-full text-gray-600 hover:bg-gray-100 hover:text-wine-700 focus-visible:ring-2 focus-visible:ring-wine-600/40 outline-none"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <Link to="/tools" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
              <img
                src="/favicon-wine.svg"
                alt="The FastTrack Logo"
                className="h-8 w-8"
              />
              <div className="flex flex-col leading-none -space-y-1">
                <span className="text-xs sm:text-sm font-brand font-semibold text-gray-900" style={{letterSpacing: "0.0005em"}}>The FastTrack</span>
                <span className="text-xs sm:text-sm font-brand font-semibold text-gray-900" style={{letterSpacing: "0.28em"}}>Madrasah</span>
              </div>
            </Link>
            </div>
            <div className="flex items-center gap-3 sm:gap-4">
              <a
                href={DONATION_LINK}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-wine-200 px-3 py-1 text-sm font-medium text-wine-700 hover:bg-wine-50 transition-colors"
              >
                <Heart className="h-4 w-4" />
                <span>Support</span>
              </a>
              {!isHome && (
                <Link
                  to="/tools"
                  className="hidden sm:inline text-sm text-gray-600 hover:text-wine-600 transition-colors"
                >
                  All Tools
                </Link>
              )}
              <Link
                to="/"
                className="flex items-center gap-1.5 text-sm text-gray-600 hover:text-wine-600 transition-colors"
              >
                <Home className="h-4 w-4" />
                <span className="hidden sm:inline">Main Site</span>
              </Link>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1">
        <Outlet />
        <SupportCard />
      </main>

      {/* Footer */}
      <footer className="border-t border-gray-200 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-2">
          <p className="text-sm text-gray-500">
            A sadaqah jaariyah from{' '}
            <a
              href="https://www.tftmadrasah.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-wine-600 hover:underline"
            >
              The FastTrack Madrasah
            </a>
          </p>
          <p className="text-xs text-gray-400">
            Qur'anic data provided by{' '}
            <a
              href="https://dev.surahapp.com/api/docs/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-500 hover:underline"
            >
              Surah App API
            </a>
            {' '}by the{' '}
            <a
              href="https://tafsir.net"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-500 hover:underline"
            >
              Tafsir Center for Qur'anic Studies
            </a>
            {' '}and the{' '}
            <a
              href="https://corpus.quran.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-500 hover:underline"
            >
              Qur'anic Arabic Corpus
            </a>
            , discovered via{' '}
            <a
              href="https://itqan.dev/en/tools/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-500 hover:underline"
            >
              Itqan.dev
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}

export default ToolsLayout;
