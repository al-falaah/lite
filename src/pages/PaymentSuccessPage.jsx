import { Helmet } from 'react-helmet-async';
import { useSearchParams, Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { PROGRAMS } from '../config/programs';
import FocusLayout from '../components/layout/FocusLayout';

const PaymentSuccessPage = () => {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get('session_id');
  const p = PROGRAMS[searchParams.get('program')];
  const programName = p ? `${p.name} (${p.shortName})` : null;

  return (
    <FocusLayout>
      <Helmet><title>Payment confirmed | The FastTrack Madrasah</title></Helmet>
      <div className="rounded-xl border border-gray-200 bg-white p-6 sm:p-8">
        <p className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700">
          <CheckCircle2 className="h-4 w-4" /> Payment confirmed
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">You are enrolled</h1>
        {programName && <p className="mt-1 text-gray-900">{programName}</p>}
        <p className="mt-4 text-gray-600">
          A welcome email is on its way with your student ID and a link to set your password.
        </p>
        <p className="mt-3 text-sm text-gray-500">
          Nothing after 10 minutes? Check your spam folder, or write to{' '}
          <a href="mailto:admin@tftmadrasah.nz" className="text-gray-900 underline">admin@tftmadrasah.nz</a>.
        </p>
        {sessionId && (
          <p className="mt-6 border-t border-gray-100 pt-4 text-xs text-gray-500">
            Reference <span className="font-mono break-all text-gray-700">{sessionId}</span>
          </p>
        )}
        <Link to="/" className="mt-6 block rounded-lg bg-wine-700 px-4 py-3 text-center text-sm font-medium text-white hover:bg-wine-800">Home</Link>
      </div>
    </FocusLayout>
  );
};

export default PaymentSuccessPage;
