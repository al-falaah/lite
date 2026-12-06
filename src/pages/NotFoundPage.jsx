import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';

const LINKS = [
  ['/programs', 'Programs'],
  ['/tools', 'Learning tools'],
  ['/blog', 'Blog'],
  ['/faqs', 'FAQs'],
  ['/login', 'Sign in'],
];

const NotFoundPage = () => (
  <>
    <Helmet><title>Page not found | The FastTrack Madrasah</title></Helmet>
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-20 sm:py-28">
      <p className="text-sm font-medium text-wine-700">404</p>
      <h1 className="mt-2 font-display text-3xl sm:text-4xl font-semibold tracking-tight text-gray-900">Page not found</h1>
      <p className="mt-3 text-gray-600">This page does not exist or has moved.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link to="/" className="rounded-lg bg-wine-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-wine-800">Home</Link>
        <Link to="/apply" className="rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-medium text-gray-900 hover:bg-gray-50">Apply</Link>
      </div>
      <ul className="mt-10 border-t border-gray-200 divide-y divide-gray-100">
        {LINKS.map(([to, label]) => (
          <li key={to}><Link to={to} className="block py-3 text-gray-700 hover:text-gray-900">{label}</Link></li>
        ))}
      </ul>
    </div>
  </>
);

export default NotFoundPage;
