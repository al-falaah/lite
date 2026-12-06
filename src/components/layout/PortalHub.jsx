import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import PortalHeader from './PortalHeader';

// Landing page for a staff role: a list of the areas that role manages.
export default function PortalHub({ title, areas }) {
  const { profile, signOut } = useAuth();
  return (
    <div className="min-h-screen bg-gray-50">
      <Helmet><title>{title} | The FastTrack Madrasah</title></Helmet>
      <PortalHeader
        title={title}
        user={profile?.full_name}
        back={profile?.role === 'director' ? { to: '/director', label: 'Director' } : undefined}
        onSignOut={() => signOut()}
        width="max-w-2xl"
      />
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <ul className="rounded-xl border border-gray-200 bg-white divide-y divide-gray-100 overflow-hidden">
          {areas.map(({ title: t, description, icon: Icon, href }) => (
            <li key={href}>
              <Link to={href} className="flex items-center gap-4 px-4 sm:px-5 py-4 hover:bg-gray-50">
                <span className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-lg border border-gray-200 text-gray-700">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium text-gray-900">{t}</span>
                  <span className="block text-sm text-gray-500 truncate">{description}</span>
                </span>
                <ChevronRight className="h-4 w-4 text-gray-400 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
