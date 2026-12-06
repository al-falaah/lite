import { Helmet } from 'react-helmet-async';
import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { CheckCircle } from 'lucide-react';
import FocusLayout from '../components/layout/FocusLayout';
import { toast } from 'sonner';

const Unsubscribe = () => {
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [unsubscribed, setUnsubscribed] = useState(false);
  const [error, setError] = useState(null);
  const email = searchParams.get('email');

  const handleUnsubscribe = async () => {
    if (!email) {
      setError('No email address provided');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

      // Call the unsubscribe function which bypasses RLS
      const response = await fetch(`${supabaseUrl}/rest/v1/rpc/unsubscribe_from_blog`, {
        method: 'POST',
        headers: {
          'apikey': anonKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          subscriber_email: email.toLowerCase().trim()
        })
      });

      if (response.ok) {
        const data = await response.json();

        if (data.success) {
          setUnsubscribed(true);
          toast.success('Successfully unsubscribed from blog updates');
        } else {
          throw new Error(data.message || 'No active subscription found with this email');
        }
      } else {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to unsubscribe');
      }
    } catch (err) {
      console.error('Unsubscribe error:', err);
      setError('Failed to unsubscribe. Please try again or contact support.');
      toast.error('Failed to unsubscribe');
    } finally {
      setLoading(false);
    }
  };

  if (!email) {
    return (
      <FocusLayout>
        <Helmet><title>Unsubscribe | The FastTrack Madrasah</title></Helmet>
        <div className="rounded-xl border border-gray-200 bg-white p-6 sm:p-8">
          <h1 className="text-xl font-semibold text-gray-900">Link incomplete</h1>
          <p className="mt-2 text-gray-600">Use the unsubscribe link at the bottom of one of our emails.</p>
          <Link to="/blog" className="mt-6 block rounded-lg bg-wine-700 px-4 py-3 text-center text-sm font-medium text-white hover:bg-wine-800">Blog</Link>
        </div>
      </FocusLayout>
    );
  }

  if (unsubscribed) {
    return (
      <FocusLayout>
        <Helmet><title>Unsubscribed | The FastTrack Madrasah</title></Helmet>
        <div className="rounded-xl border border-gray-200 bg-white p-6 sm:p-8">
          <p className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700"><CheckCircle className="h-4 w-4" /> Unsubscribed</p>
          <h1 className="mt-2 text-xl font-semibold text-gray-900">You will not get article emails</h1>
          <p className="mt-2 text-gray-600">You can subscribe again from the blog at any time.</p>
          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            <Link to="/blog" className="rounded-lg bg-wine-700 px-4 py-3 text-center text-sm font-medium text-white hover:bg-wine-800">Blog</Link>
            <Link to="/" className="rounded-lg border border-gray-300 px-4 py-3 text-center text-sm font-medium text-gray-900 hover:bg-gray-50">Home</Link>
          </div>
        </div>
      </FocusLayout>
    );
  }

  return (
    <FocusLayout>
      <Helmet><title>Unsubscribe | The FastTrack Madrasah</title></Helmet>
      <div className="rounded-xl border border-gray-200 bg-white p-6 sm:p-8">
        <h1 className="text-xl font-semibold text-gray-900">Unsubscribe from article emails</h1>
        <p className="mt-2 text-gray-600">You will stop receiving an email when we publish an article.</p>
        <p className="mt-4 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700 break-all">{email}</p>
        {error && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <div className="mt-6 grid gap-2">
          <button
            onClick={handleUnsubscribe}
            disabled={loading}
            className="rounded-lg bg-gray-900 px-4 py-3 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
          >
            {loading ? 'Unsubscribing…' : 'Unsubscribe'}
          </button>
          <Link to="/blog" className="rounded-lg border border-gray-300 px-4 py-3 text-center text-sm font-medium text-gray-900 hover:bg-gray-50">Cancel</Link>
        </div>
      </div>
    </FocusLayout>
  );
};

export default Unsubscribe;
