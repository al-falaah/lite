import { Link } from 'react-router-dom';
import { LogOut, ArrowLeft } from 'lucide-react';

// Shared top bar for the staff and student portals.
//   title     portal name shown after the logo ("Admin", "Director", ...)
//   user      name shown on the right (desktop only)
//   meta      small line under the name, e.g. a staff ID
//   back      optional { to, label } link shown before the title
//   actions   extra buttons placed before "Sign out"
//   onSignOut called by the sign-out button; omit to hide it
//   tabs      optional [{ id, label, icon }]; with active + onTab renders a tab bar
//   width     max-width class for the inner container
export default function PortalHeader({
  title, user, meta, back, actions, onSignOut,
  tabs, active, onTab, width = 'max-w-6xl', sticky = true,
}) {
  return (
    <div className={`${sticky ? 'sticky top-0 z-40' : ''} bg-white border-b border-gray-200`}>
      <div className={`${width} mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3`}>
        <div className="flex items-center gap-3 min-w-0">
          {back && (
            <Link to={back.to} className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900" aria-label={back.label || 'Back'}>
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">{back.label || 'Back'}</span>
            </Link>
          )}
          <Link to="/" className="shrink-0" aria-label="The FastTrack Madrasah, home">
            <img src="/favicon-wine.svg" alt="" className="h-7 w-7" />
          </Link>
          <span className="text-gray-300" aria-hidden="true">/</span>
          <h1 className="text-sm sm:text-base font-semibold text-gray-900 truncate">{title}</h1>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {user && (
            <div className="hidden md:block text-right mr-2">
              <p className="text-sm text-gray-900 truncate max-w-[180px]">{user}</p>
              {meta && <p className="text-xs text-gray-500">{meta}</p>}
            </div>
          )}
          {actions}
          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg px-2.5 text-sm text-gray-600 hover:bg-gray-100 hover:text-gray-900"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          )}
        </div>
      </div>

      {tabs && (
        <nav className={`${width} mx-auto px-4 sm:px-6 flex gap-5 overflow-x-auto scrollbar-hide`} aria-label="Sections">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onTab(id)}
              aria-current={active === id ? 'page' : undefined}
              className={`inline-flex items-center gap-2 py-2.5 text-sm whitespace-nowrap border-b-2 -mb-px transition-colors ${
                active === id ? 'border-gray-900 text-gray-900 font-medium' : 'border-transparent text-gray-500 hover:text-gray-900'
              }`}
            >
              {Icon && <Icon className="h-4 w-4" />}
              {label}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

