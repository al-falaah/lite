import { Helmet } from 'react-helmet-async';
import { useSearchParams, Link } from 'react-router-dom';
import { PROGRAMS, PROGRAM_IDS } from '../config/programs';
import FocusLayout from '../components/layout/FocusLayout';

const PaymentCancelPage = () => {
  const [searchParams] = useSearchParams();
  const program = searchParams.get('program') || PROGRAM_IDS.ESSENTIALS;
  const email = searchParams.get('email') || '';
  const programName = PROGRAMS[program]?.name || 'your program';
  const retry = `/payment?email=${encodeURIComponent(email)}&program=${encodeURIComponent(program)}`;

  return (
    <FocusLayout>
      <Helmet><title>Payment not completed | The FastTrack Madrasah</title></Helmet>
      <div className="rounded-xl border border-gray-200 bg-white p-6 sm:p-8">
        <p className="text-sm font-medium text-red-700">Payment not completed</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">No payment was taken</h1>
        <p className="mt-3 text-gray-600">
          The payment for <span className="text-gray-900 font-medium">{programName}</span> was cancelled or declined.
          Check your card details, or try another card.
        </p>
        <div className="mt-6 grid gap-2">
          <Link to={retry} className="rounded-lg bg-wine-700 px-4 py-3 text-center text-sm font-medium text-white hover:bg-wine-800">Try again</Link>
          <Link to="/student" className="rounded-lg border border-gray-300 px-4 py-3 text-center text-sm font-medium text-gray-900 hover:bg-gray-50">Student portal</Link>
        </div>
      </div>
    </FocusLayout>
  );
};

export default PaymentCancelPage;
