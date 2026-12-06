import { Link } from 'react-router-dom';
import { Mail, Phone, MessageCircle, Facebook, Instagram, Youtube } from 'lucide-react';
import DonateLink from '../common/DonateLink';
import { Brand } from './SiteHeader';
import { NAV } from './nav';

const SOCIAL = [
  { href: 'https://www.facebook.com/share/1BLq4A9uWp/?mibextid=wwXIfr', label: 'Facebook', Icon: Facebook },
  { href: 'https://www.instagram.com/the.fasttrack.madrasah?igsh=MWN1dGE1bzc1Nms4dg%3D%3D&utm_source=qr', label: 'Instagram', Icon: Instagram },
  { href: 'https://www.youtube.com/@tftmadrasah', label: 'YouTube', Icon: Youtube },
];

// Site-wide footer for the public pages (PublicLayout).
export default function SiteFooter() {
  const col = 'text-sm text-gray-600 hover:text-gray-900';
  return (
    <footer className="border-t border-gray-200 bg-gray-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Brand />
          <p className="mt-3 text-sm text-gray-500">Online madrasah, based in New Zealand.</p>
          <div className="mt-4 flex gap-2">
            {SOCIAL.map(({ href, label, Icon }) => (
              <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label}
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-gray-900">
                <Icon className="h-4 w-4" />
              </a>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-gray-900">Madrasah</h3>
          <ul className="mt-3 space-y-2">
            {NAV.map((n) => <li key={n.to}><Link to={n.to} className={col}>{n.label}</Link></li>)}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-gray-900">Get involved</h3>
          <ul className="mt-3 space-y-2">
            <li><Link to="/apply" className={col}>Apply</Link></li>
            <li><DonateLink className={col}>Donate</DonateLink></li>
            <li><Link to="/vacancies" className={col}>Careers</Link></li>
            <li><Link to="/verify" className={col}>Verify a certificate</Link></li>
            <li><Link to="/login" className={col}>Sign in</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-gray-900">Contact</h3>
          <ul className="mt-3 space-y-2">
            <li><a href="mailto:salam@tftmadrasah.nz" className={`${col} inline-flex items-center gap-2`}><Mail className="h-4 w-4" />salam@tftmadrasah.nz</a></li>
            <li><a href="tel:+64272131486" className={`${col} inline-flex items-center gap-2`}><Phone className="h-4 w-4" />+64 27 213 1486</a></li>
            <li><a href="https://wa.me/64224653509" target="_blank" rel="noopener noreferrer" className={`${col} inline-flex items-center gap-2`}><MessageCircle className="h-4 w-4" />WhatsApp +64 22 465 3509</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-gray-200">
        <p className="max-w-6xl mx-auto px-4 sm:px-6 py-5 text-xs text-gray-500">
          © {new Date().getFullYear()} The FastTrack Madrasah
        </p>
      </div>
    </footer>
  );
}
