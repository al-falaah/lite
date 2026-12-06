import { Helmet } from 'react-helmet-async';
import { Mail } from 'lucide-react';

// Add open roles here: { id, role, description, responsibilities: [] }
const VACANCIES = [];

const btn = 'inline-flex items-center gap-2 rounded-lg bg-wine-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-wine-800';

const VacanciesPage = () => (
  <>
    <Helmet><title>Careers | The FastTrack Madrasah</title></Helmet>

    <header className="border-b border-gray-200">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-gray-900">Careers</h1>
        <p className="mt-3 text-lg text-gray-600">Teaching and support roles at the madrasah.</p>
      </div>
    </header>

    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-6">
      {VACANCIES.length > 0 ? VACANCIES.map((v) => (
        <article key={v.id} className="rounded-xl border border-gray-200 p-5 sm:p-8">
          <h2 className="text-xl font-semibold text-gray-900">{v.role}</h2>
          <p className="mt-2 text-gray-700 leading-relaxed">{v.description}</p>
          {v.responsibilities?.length > 0 && (
            <ul className="mt-4 list-disc pl-5 space-y-1 text-sm text-gray-700">
              {v.responsibilities.map((r) => <li key={r}>{r}</li>)}
            </ul>
          )}
          <a href={`mailto:admin@tftmadrasah.nz?subject=${encodeURIComponent(`Application: ${v.role}`)}`} className={`mt-6 ${btn}`}>
            <Mail className="h-4 w-4" /> Apply by email
          </a>
        </article>
      )) : (
        <div className="rounded-xl border border-gray-200 p-5 sm:p-8">
          <h2 className="text-lg font-semibold text-gray-900">No open roles</h2>
          <p className="mt-1 text-gray-600">You can still send your CV. We keep it on file for future roles.</p>
          <a href="mailto:admin@tftmadrasah.nz?subject=General%20application" className={`mt-5 ${btn}`}>
            <Mail className="h-4 w-4" /> Send your CV
          </a>
        </div>
      )}
      <p className="text-sm text-gray-500">
        Questions: <a href="mailto:admin@tftmadrasah.nz" className="text-gray-900 hover:text-wine-700">admin@tftmadrasah.nz</a>
      </p>
    </div>
  </>
);

export default VacanciesPage;
