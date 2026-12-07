import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Menu, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

// Sidebar layout for the academic staff tools: courses, tests, lesson plans
// and the blog. Desktop: fixed sidebar. Phone: top bar with a slide-in menu.

const ACADEMIC_NAV = [
  { id: 'courses', label: 'Courses', to: '/research/admin' },
  { id: 'tests', label: 'Tests', to: '/research/admin?s=tests' },
  { id: 'plans', label: 'Lesson plans', to: '/research/admin?s=plans' },
  { id: 'results', label: 'Results', to: '/research/admin?s=results' },
  { id: 'blog', label: 'Blog', to: '/blog/admin' },
];

const ROLE_LABEL = { director: 'Director', academic_dean: 'Academic dean' };

export default function StaffShell({ active, children, wide = false }) {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const hub = profile?.role === 'director' ? '/director' : '/academic-dean';

  const logout = async () => {
    try { await signOut(); } finally { navigate('/login'); }
  };

  const nav = (
    <>
      <div className="flex items-center gap-2.5 px-5 py-5">
        <img src="/favicon-wine.svg" alt="" className="h-8 w-8" />
        <div className="leading-tight">
          <div className="text-sm font-semibold text-gray-900">The FastTrack Madrasah</div>
          <div className="text-xs text-gray-500">Academic</div>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 px-3 text-sm">
        {ACADEMIC_NAV.map((n) => (
          <Link
            key={n.id}
            to={n.to}
            onClick={() => setOpen(false)}
            className={`block rounded-md px-3 py-2 ${active === n.id ? 'bg-gray-100 font-medium text-gray-900' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'}`}
          >
            {n.label}
          </Link>
        ))}
        <Link to={hub} className="mt-4 flex items-center gap-2 rounded-md px-3 py-2 text-gray-500 hover:bg-gray-50 hover:text-gray-900">
          <ArrowLeft className="h-4 w-4" /> Back to hub
        </Link>
      </nav>
      <div className="border-t border-gray-200 p-4 text-sm">
        <div className="truncate font-medium text-gray-900">{profile?.full_name || 'Staff'}</div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-gray-500">{ROLE_LABEL[profile?.role] || ''}</span>
          <button onClick={logout} className="text-xs text-gray-500 hover:text-gray-900">Sign out</button>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-gray-200 bg-white md:flex">{nav}</aside>

      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-gray-200 bg-white px-4 md:hidden">
        <button onClick={() => setOpen(true)} aria-label="Open menu" className="-ml-1 rounded p-1.5 text-gray-600 hover:bg-gray-100"><Menu className="h-5 w-5" /></button>
        <img src="/favicon-wine.svg" alt="" className="h-6 w-6" />
        <span className="text-sm font-medium">{ACADEMIC_NAV.find((n) => n.id === active)?.label || 'Academic'}</span>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-gray-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-white shadow-xl">
            <button onClick={() => setOpen(false)} aria-label="Close menu" className="absolute right-3 top-4 rounded p-1 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            {nav}
          </aside>
        </div>
      )}

      <main className="md:pl-60">
        <div className={wide ? '' : 'mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-8'}>{children}</div>
      </main>
    </div>
  );
}
