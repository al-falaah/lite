import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X, Heart } from 'lucide-react';
import DonateLink from '../common/DonateLink';
import { NAV } from './nav';


export function Brand({ light = false }) {
  const ink = light ? 'text-white' : 'text-gray-900';
  return (
    <span className="flex items-center gap-2">
      <img src={light ? '/favicon-white.svg' : '/favicon-wine.svg'} alt="" className="h-8 w-8" />
      <span className={`flex flex-col leading-none -space-y-1 ${ink}`}>
        <span className="text-sm font-brand font-semibold" style={{ letterSpacing: '0.0005em' }}>The FastTrack</span>
        <span className="text-sm font-brand font-semibold" style={{ letterSpacing: '0.28em' }}>Madrasah</span>
      </span>
    </span>
  );
}

// Site-wide header for the public pages (PublicLayout).
export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  const link = ({ isActive }) =>
    `px-3 py-2 text-sm rounded-md transition-colors ${isActive ? 'text-gray-900 font-medium' : 'text-gray-600 hover:text-gray-900'}`;

  return (
    <header className="sticky top-0 z-50 border-b border-gray-200 bg-white/95 backdrop-blur-sm">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link to="/" aria-label="The FastTrack Madrasah, home"><Brand /></Link>

        <nav className="hidden lg:flex items-center gap-1" aria-label="Main">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} className={link}>{n.label}</NavLink>)}
        </nav>

        <div className="hidden lg:flex items-center gap-2">
          <DonateLink className="px-3 py-2 text-sm text-gray-600 hover:text-gray-900 inline-flex items-center gap-1.5">
            <Heart className="h-4 w-4" /> Donate
          </DonateLink>
          <Link to="/login" className="px-3 py-2 text-sm text-gray-600 hover:text-gray-900">Sign in</Link>
          <Link to="/apply" className="ml-1 rounded-lg bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800">Apply</Link>
        </div>

        <div className="flex lg:hidden items-center gap-1">
          <Link to="/apply" className="rounded-lg bg-wine-700 px-3.5 py-2 text-sm font-medium text-white">Apply</Link>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="lg:hidden fixed inset-x-0 top-16 bottom-0 bg-white overflow-y-auto border-t border-gray-200">
          <nav className="px-4 py-3" aria-label="Main">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) => `block px-2 py-3.5 text-base border-b border-gray-100 ${isActive ? 'text-wine-700 font-medium' : 'text-gray-900'}`}
              >
                {n.label}
              </NavLink>
            ))}
            <Link to="/vacancies" className="block px-2 py-3.5 text-base text-gray-900 border-b border-gray-100">Careers</Link>
            <DonateLink className="flex items-center gap-2 px-2 py-3.5 text-base text-gray-900 border-b border-gray-100">
              <Heart className="h-4 w-4 text-wine-700" /> Donate
            </DonateLink>
          </nav>
          <div className="px-4 pt-2 pb-8 grid gap-2">
            <Link to="/apply" className="rounded-lg bg-wine-700 px-4 py-3 text-center text-sm font-medium text-white">Apply</Link>
            <Link to="/login" className="rounded-lg border border-gray-300 px-4 py-3 text-center text-sm font-medium text-gray-900">Sign in</Link>
          </div>
        </div>
      )}
    </header>
  );
}
