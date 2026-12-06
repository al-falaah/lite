import { useLocation, Link, Navigate } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { Helmet } from 'react-helmet-async';
import FocusLayout from '../components/layout/FocusLayout';

const STEPS = [
  'We check availability and your details.',
  'We work out delivery to your address.',
  'We email you an invoice with the total and how to pay.',
  'You pay.',
  'We ship your order.',
];

const StoreOrderConfirmation = () => {
  const location = useLocation();
  const { orderNumber, items, subtotal } = location.state || {};

  if (!orderNumber) return <Navigate to="/store" replace />;

  return (
    <FocusLayout width="max-w-lg">
      <Helmet><title>Order received | The FastTrack Madrasah Store</title></Helmet>

      <div className="rounded-xl border border-gray-200 bg-white p-6 sm:p-8">
        <p className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700">
          <CheckCircle2 className="h-4 w-4" /> Order received
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">Order #{orderNumber}</h1>
        <p className="mt-1 text-sm text-gray-500">Keep this number for reference.</p>

        {items?.length > 0 && (
          <div className="mt-6 border-t border-gray-100 pt-4">
            <ul className="space-y-2 text-sm">
              {items.map((item) => (
                <li key={item.productId} className="flex justify-between gap-4">
                  <span className="text-gray-700">{item.productName} × {item.quantity}</span>
                  <span className="text-gray-900">${(item.price * item.quantity).toFixed(2)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex justify-between border-t border-gray-100 pt-3 text-sm font-medium text-gray-900">
              <span>Subtotal</span><span>${subtotal?.toFixed(2)}</span>
            </div>
            <p className="mt-1 text-right text-xs text-gray-500">Delivery is added on the invoice.</p>
          </div>
        )}

        <h2 className="mt-8 text-sm font-semibold text-gray-900">Next</h2>
        <ol className="mt-2 list-decimal pl-5 space-y-1.5 text-sm text-gray-700">
          {STEPS.map((s) => <li key={s}>{s}</li>)}
        </ol>

        <div className="mt-8 grid gap-2 sm:grid-cols-2">
          <Link to="/store" className="rounded-lg bg-wine-700 px-4 py-3 text-center text-sm font-medium text-white hover:bg-wine-800">Back to store</Link>
          <Link to="/" className="rounded-lg border border-gray-300 px-4 py-3 text-center text-sm font-medium text-gray-900 hover:bg-gray-50">Home</Link>
        </div>
      </div>
    </FocusLayout>
  );
};

export default StoreOrderConfirmation;
