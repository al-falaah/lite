import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import useTimeAwayBadge from '../../hooks/useTimeAwayBadge';
import { staffAlerts } from '../../services/staffAlerts';
import { Menu, X, ScrollText, ChevronLeft, Sun, Users, Mic, MessageCircle, User } from 'lucide-react';
import useKeyboardOpen from '../../hooks/useKeyboardOpen';
import useIsPhone from '../../hooks/useIsPhone';
import AdabGuide from '../common/AdabGuide';
import { useAuth } from '../../context/AuthContext';
import Brand from '../common/Brand';
import { LIVE, useLive } from '../../services/live';

// Sidebar layout for every staff area: teacher, registrar, academic dean and
// director. Each role sees only its own sections. Desktop: fixed sidebar.
// Phone: top bar with a slide-in menu.

const SCHOOL = {
  title: 'School',
  items: [
    { label: 'Applications', to: '/admin?tab=applications' },
    { label: 'Students', to: '/admin?tab=students' },
    { label: 'Teachers', to: '/admin?tab=teachers' },
    { label: 'Scheduling', to: '/admin?tab=availability' },
    { label: 'Certificates', to: '/admin?tab=certificates' },
  ],
};

const ACADEMIC = {
  title: 'Academic',
  items: [
    { label: 'Courses', to: '/research/admin' },
    { label: 'Tests', to: '/research/admin?s=tests' },
    { label: 'Lesson plans', to: '/research/admin?s=plans' },
    { label: 'Results', to: '/research/admin?s=results' },
    { label: 'Feedback', to: '/research/admin?s=feedback' },
    { label: 'Blog', to: '/blog/admin' },
    { label: 'Brand studio', to: '/academic-dean/studio' },
  ],
};

const NAV = {
  teacher: [
    {
      items: [
        { label: 'Home', to: '/teacher' },
        { label: 'Students', to: '/teacher?tab=students', also: ['/teacher/students/'] },
        { label: 'Chat', to: '/teacher?tab=messages' },
        { label: 'Recitations', to: '/teacher?tab=recitations' },
        { label: 'Lessons', to: '/teacher?tab=lessons' },
        { label: 'Calendar', to: '/teacher?tab=calendar' },
        { label: 'Class changes', to: '/teacher?tab=leave' },
      ],
    },
  ],
  registrar: [
    { items: [{ label: 'Calendar', to: '/admin?tab=calendar' }, { label: 'Class changes', to: '/admin?tab=leave' }] },
    SCHOOL,
    { title: 'Business', items: [{ label: 'Store', to: '/store/admin' }] },
  ],
  academic_dean: [ACADEMIC],
  director: [
    {
      items: [
        { label: 'Overview', to: '/director' },
        { label: 'Calendar', to: '/director?tab=calendar' },
        { label: 'Class changes', to: '/director?tab=leave' },
        { label: 'Planner', to: '/director?tab=planner' },
      ],
    },
    SCHOOL,
    ACADEMIC,
    {
      title: 'Business',
      items: [
        { label: 'Store', to: '/store/admin' },
        { label: 'Referrals', to: '/director?tab=referrals' },
      ],
    },
    {
      title: 'Admin',
      items: [
        { label: 'Staff and roles', to: '/admin/roles' },
        { label: 'Settings', to: '/director?tab=settings' },
      ],
    },
  ],
};

// Teacher on a phone: five bottom tabs instead of the slide-in menu.
const TEACHER_TABS = [
  { id: 'home', label: 'Today', to: '/teacher', icon: Sun },
  { id: 'students', label: 'Students', to: '/teacher?tab=students', icon: Users },
  { id: 'recitations', label: 'Grade', to: '/teacher?tab=recitations', icon: Mic },
  { id: 'messages', label: 'Chat', to: '/teacher?tab=messages', icon: MessageCircle },
  { id: 'me', label: 'Me', to: '/teacher?tab=me', icon: User, also: ['lessons', 'calendar', 'leave'] },
];
function teacherTab({ pathname, search }) {
  if (pathname.startsWith('/teacher/students/')) return TEACHER_TABS[1];
  const t = new URLSearchParams(search).get('tab') || 'home';
  return TEACHER_TABS.find((x) => x.id === t || x.also?.includes(t)) || TEACHER_TABS[0];
}

const ROLE_LABEL = { teacher: 'Teacher', registrar: 'Registrar', academic_dean: 'Academic dean', director: 'Director' };

// The active item: same path, and every query value it names matches the
// current URL. An item without a query wins only when no sibling matches.
function activeItem(items, { pathname, search }) {
  const cur = new URLSearchParams(search);
  const parsed = items.map((i) => {
    const [path, q = ''] = i.to.split('?');
    return { i, path, params: [...new URLSearchParams(q)] };
  });
  const also = parsed.find((p) => p.i.also?.some((pre) => pathname.startsWith(pre)));
  if (also) return also.i;
  const same = parsed.filter((p) => p.path === pathname);
  const exact = same.find((p) => p.params.length && p.params.every(([k, v]) => cur.get(k) === v));
  return (exact || same.find((p) => !p.params.length))?.i || null;
}

// phoneBack (teacher, phone): { title, sub, onBack, right } shows a back
// header and no tab bar, for pages opened from a tab (a student's page).
export default function StaffShell({ children, wide = false, role: roleProp, name: nameProp, onSignOut, badges: given = {}, phoneBack = null }) {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [showAdab, setShowAdab] = useState(false);
  const role = roleProp || profile?.role || 'director';
  const adab = role === 'teacher' || role === 'director';
  const groups = NAV[role] || NAV.director;
  // Class changes badge: requests to decide (teacher), or entries not yet seen (registrar, director).
  const leaveTo = groups.flatMap((g) => g.items).find((n) => n.label === 'Class changes')?.to;
  const leaveCount = useTimeAwayBadge(leaveTo ? (role === 'teacher' ? 'teacher' : 'staff') : null);
  // School office and director: what is waiting on the office. Recounted on each page change.
  const office = role === 'registrar' || role === 'director';
  const [todo, setTodo] = useState({});
  const [officeTick, setOfficeTick] = useState(0);
  useLive(LIVE.office, () => setOfficeTick((n) => n + 1), office);
  useEffect(() => {
    if (!office) return undefined;
    let live = true;
    staffAlerts().then((t) => { if (live) setTodo(t); }).catch(() => {});
    return () => { live = false; };
  }, [office, location.pathname, location.search, officeTick]);
  const badges = {
    ...(office && {
      '/admin?tab=applications': todo.applications,
      '/admin?tab=availability': todo.scheduling,
      '/admin?tab=certificates': todo.certificates,
      '/store/admin': todo.store,
    }),
    ...given,
    ...(leaveTo && { [leaveTo]: leaveCount }),
    ...(role === 'teacher' && { '/teacher?tab=me': leaveCount }),
  };
  const anyBadge = groups.some((g) => g.items.some((n) => badges[n.to] > 0));
  const active = activeItem(groups.flatMap((g) => g.items), location);
  const phone = useIsPhone();
  const keyboardOpen = useKeyboardOpen();
  const tabbed = role === 'teacher' && phone;
  const tTab = teacherTab(location);

  const logout = async () => {
    if (onSignOut) { onSignOut(); return; }
    try { await signOut(); } finally { navigate('/login'); }
  };

  const nav = (
    <>
      <Link to="/" className="block px-5 py-4" aria-label="The FastTrack Madrasah, home">
        <Brand />
        <div className="mt-1.5 pl-10 text-xs text-gray-500">{ROLE_LABEL[role]}</div>
      </Link>
      <nav className="flex-1 space-y-3 overflow-y-auto px-3 pb-4 text-sm">
        {groups.map((g, gi) => (
          <div key={g.title || gi}>
            {g.title && <p className="px-3 pb-1 text-xs font-medium text-gray-400">{g.title}</p>}
            {g.items.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                onClick={() => setOpen(false)}
                className={`flex items-center justify-between rounded-md px-3 py-1 ${active === n ? 'bg-gray-100 font-medium text-gray-900' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'}`}
              >
                {n.label}
                {badges[n.to] > 0 && <span className="rounded-full bg-wine-700 px-1.5 text-[11px] font-semibold text-white">{badges[n.to]}</span>}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-gray-200 p-4 text-sm">
        {adab && (
          <button onClick={() => { setOpen(false); setShowAdab(true); }} className="-mx-1 mb-3 flex w-full items-center gap-2 rounded-md px-1 py-1 text-gray-600 hover:text-gray-900">
            <ScrollText className="h-4 w-4" /> Ādāb al-Muʿallim
          </button>
        )}
        <div className="truncate font-medium text-gray-900">{nameProp || profile?.full_name || 'Staff'}</div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-gray-500">{ROLE_LABEL[role]}</span>
          <button onClick={logout} className="text-xs text-gray-500 hover:text-gray-900">Sign out</button>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-gray-200 bg-white md:flex">{nav}</aside>

      {tabbed && (phoneBack ? (
        <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-gray-200 bg-white px-2">
          <button onClick={phoneBack.onBack} aria-label="Back" className="rounded-md p-2 text-gray-900 hover:bg-gray-100"><ChevronLeft className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[15px] font-semibold">{phoneBack.title}</div>
            {phoneBack.sub && <div className="truncate text-[11px] text-gray-500">{phoneBack.sub}</div>}
          </div>
          {phoneBack.right}
        </header>
      ) : (
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-gray-200 bg-white px-4">
          <h1 className="text-[17px] font-semibold">{tTab.label}</h1>
          {tTab.id === 'home' && (
            <button onClick={() => setShowAdab(true)} aria-label="Ādāb al-Muʿallim: teaching etiquette" title="Ādāb al-Muʿallim" className="-mr-2 rounded p-2 text-wine-700 hover:bg-gray-100">
              <ScrollText className="h-5 w-5" />
            </button>
          )}
        </header>
      ))}
      {tabbed && !phoneBack && !keyboardOpen && (
        <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-gray-200 bg-white" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }} aria-label="Sections">
          {TEACHER_TABS.map((t) => {
            const on = t.id === tTab.id;
            const n = badges[t.to];
            return (
              <Link key={t.id} to={t.to} aria-current={on ? 'page' : undefined}
                className={`relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium ${on ? 'text-wine-700' : 'text-gray-500'}`}>
                <t.icon className="h-[22px] w-[22px]" strokeWidth={on ? 2 : 1.6} />
                {t.label}
                {n > 0 && <span className="absolute left-1/2 top-1.5 ml-1.5 rounded-full bg-wine-700 px-1 text-[10px] font-semibold leading-4 text-white">{n}</span>}
              </Link>
            );
          })}
        </nav>
      )}

      <header className={`sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-gray-200 bg-white px-4 md:hidden ${tabbed ? 'hidden' : ''}`}>
        <button onClick={() => setOpen(true)} aria-label={anyBadge ? 'Open menu, items need attention' : 'Open menu'} className="relative -ml-1 rounded p-1.5 text-gray-600 hover:bg-gray-100">
          <Menu className="h-5 w-5" />
          {anyBadge && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-wine-700" />}
        </button>
        <img src="/favicon-wine.svg" alt="" className="h-6 w-6" />
        <span className="text-sm font-medium">{active?.label || ROLE_LABEL[role]}</span>
        {adab && (
          <button onClick={() => setShowAdab(true)} aria-label="Ādāb al-Muʿallim: teaching etiquette" title="Ādāb al-Muʿallim" className="ml-auto rounded p-1.5 text-gray-600 hover:bg-gray-100">
            <ScrollText className="h-5 w-5" />
          </button>
        )}
      </header>
      {showAdab && <AdabGuide who="teacher" onClose={() => setShowAdab(false)} />}
      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-gray-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-white shadow-xl">
            <button onClick={() => setOpen(false)} aria-label="Close menu" className="absolute right-3 top-4 rounded p-1 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            {nav}
          </aside>
        </div>
      )}

      <main className={`md:pl-60 ${tabbed && !phoneBack ? 'pb-24' : ''}`}>
        <div className={wide ? '' : 'mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8'}>{children}</div>
      </main>
    </div>
  );
}
