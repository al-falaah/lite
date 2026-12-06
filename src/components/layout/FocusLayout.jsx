import { Link } from 'react-router-dom';
import { Brand } from './SiteHeader';

// Minimal frame for single-task screens: payment results, password pages, access messages.
export default function FocusLayout({ children, width = 'max-w-md', aside }) {
  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <Link to="/" aria-label="The FastTrack Madrasah, home"><Brand /></Link>
          {aside}
        </div>
      </header>
      <main className={`flex-1 w-full ${width} mx-auto px-4 sm:px-6 py-10 sm:py-16`}>{children}</main>
      <footer className="py-6 text-center text-xs text-gray-500">
        Help: <a href="mailto:salam@tftmadrasah.nz" className="hover:text-gray-900">salam@tftmadrasah.nz</a>
        {' · '}
        <a href="https://wa.me/64224653509" target="_blank" rel="noopener noreferrer" className="hover:text-gray-900">WhatsApp</a>
      </footer>
    </div>
  );
}
