import { Helmet } from 'react-helmet-async';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../services/supabase';
import { toast } from 'sonner';
import { PASSWORD_RULES, PASSWORD_HINT, passwordOk, passwordError } from '../utils/password';
import { Loader2, Lock, Eye, EyeOff, Check } from 'lucide-react';
import FocusLayout from '../components/layout/FocusLayout';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [validToken, setValidToken] = useState(false);
  const [checkingToken, setCheckingToken] = useState(true);
  const [passwordUpdated, setPasswordUpdated] = useState(false);
  const [, setAuthSubscription] = useState(null);
  const [isFirstTime, setIsFirstTime] = useState(false);

  useEffect(() => {
    // Skip token validation if password has been updated
    if (passwordUpdated) {
      return;
    }

    // Listen for auth state changes to catch when Supabase processes the hash
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      // Ignore all events if password has been updated
      if (passwordUpdated) {
        console.log('Auth event ignored (password already updated):', event);
        return;
      }

      console.log('Auth state changed:', event, session);

      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') {
        setValidToken(true);
        setCheckingToken(false);
        // Detect first-time user (invited, never signed in before)
        if (session?.user && !session.user.last_sign_in_at) {
          setIsFirstTime(true);
        }
      } else if (event === 'USER_UPDATED') {
        // Password was successfully updated, now navigate
        console.log('Password updated via USER_UPDATED event');

        setPasswordUpdated(true);
        toast.success(isFirstTime ? 'Account activated! Redirecting...' : 'Password updated successfully!');

        // Use the session data from the event instead of calling getUser
        console.log('Session user:', session?.user);
        const user = session?.user;
        const role = user?.user_metadata?.role;

        console.log('User role:', role);
        console.log('Email confirmed:', user?.email_confirmed_at);

        // Redirect after a brief delay
        setTimeout(() => {
          console.log('Timeout executing, stopping loading and navigating...');
          setLoading(false);

          if (role === 'director') {
            navigate('/director', { replace: true });
          } else if (role === 'registrar') {
            navigate('/registrar', { replace: true });
          } else if (role === 'academic_dean') {
            navigate('/academic-dean', { replace: true });
          } else if (role === 'teacher') {
            navigate('/teacher', { replace: true });
          } else if (role === 'student') {
            navigate('/student', { replace: true });
          } else {
            navigate('/login', { replace: true });
          }
        }, 1500);
      }
    });

    // Store subscription reference so we can unsubscribe from handleResetPassword
    setAuthSubscription(subscription);

    // Also check immediately in case session already exists
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();

      if (session) {
        setValidToken(true);
        setCheckingToken(false);
      } else {
        // Wait a bit for the auth state change to fire
        setTimeout(() => {
          if (!validToken) {
            toast.error('Invalid or expired reset link');
            setTimeout(() => navigate('/forgot-password'), 2000);
            setCheckingToken(false);
          }
        }, 2000);
      }
    };

    checkSession();

    // Cleanup subscription
    return () => {
      subscription.unsubscribe();
    };
  }, [navigate, validToken, passwordUpdated]);

  const handleResetPassword = async (e) => {
    e.preventDefault();
    console.log('=== handleResetPassword called ===');

    if (!password || !confirmPassword) {
      toast.error('Please fill in all fields');
      return;
    }

    if (!passwordOk(password)) {
      toast.error(PASSWORD_HINT);
      return;
    }

    if (password !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    console.log('Validation passed, updating password...');
    setLoading(true);

    try {
      // Update password - don't await, let the USER_UPDATED event handle navigation
      console.log('Calling supabase.auth.updateUser...');
      supabase.auth.updateUser({ password: password }).then(({ error, data }) => {
        console.log('updateUser promise resolved. Error:', error, 'Data:', data);

        if (error) {
          console.error('Password update error:', error);
          toast.error(passwordError(error));
          setLoading(false);
          setPasswordUpdated(false);
        }
      });

      // Mark as updating immediately to trigger auth event handler
      console.log('Password update initiated, waiting for USER_UPDATED event...');

    } catch (err) {
      console.error('Password update error:', err);
      toast.error('An error occurred. Please try again.');
      setLoading(false);
    }
  };

  if (checkingToken) {
    return (
      <FocusLayout>
        <div className="text-center text-gray-600">
          <Loader2 className="h-6 w-6 text-gray-400 animate-spin mx-auto mb-3" />
          Checking your link…
        </div>
      </FocusLayout>
    );
  }

  if (!validToken) {
    return (
      <FocusLayout>
        <div className="rounded-xl border border-gray-200 bg-white p-6 sm:p-8">
          <h1 className="text-xl font-semibold text-gray-900">This link has expired</h1>
          <p className="mt-2 text-gray-600">Taking you to request a new one…</p>
        </div>
      </FocusLayout>
    );
  }

  return (
    <FocusLayout>
      <Helmet><title>{isFirstTime ? 'Set your password' : 'Reset password'} | The FastTrack Madrasah</title></Helmet>
      <div>
        <div className="rounded-xl border border-gray-200 bg-white p-6 sm:p-8">
          <div className="mb-6">
            <h1 className="text-xl font-semibold text-gray-900">{isFirstTime ? 'Set your password' : 'Choose a new password'}</h1>
            <p className="mt-1 text-sm text-gray-600">{PASSWORD_HINT}</p>
          </div>

          <form onSubmit={handleResetPassword} className="space-y-6">
            {/* New Password Field */}
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
                {isFirstTime ? 'Password' : 'New password'}
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-10 pr-10 w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-wine-500 focus:border-transparent transition-colors"
                  disabled={loading}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  disabled={loading}
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
              <ul className="mt-2 space-y-1 text-xs" aria-live="polite">
                {PASSWORD_RULES.map((r) => {
                  const ok = r.test(password);
                  return (
                    <li key={r.id} className={`flex items-center gap-1.5 ${ok ? 'text-green-700' : 'text-gray-500'}`}>
                      {ok ? <Check className="h-3.5 w-3.5" /> : <span className="inline-block h-3.5 w-3.5 text-center leading-[0.875rem]">·</span>}
                      {r.label}
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Confirm Password Field */}
            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-2">
                Confirm password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
                <input
                  id="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="pl-10 pr-10 w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-wine-500 focus:border-transparent transition-colors"
                  placeholder="Type it again"
                  disabled={loading}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  disabled={loading}
                >
                  {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-wine-700 text-white py-3 rounded-lg text-sm font-medium hover:bg-wine-800 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  {isFirstTime ? 'Setting up...' : 'Updating password...'}
                </>
              ) : (
                isFirstTime ? 'Set password' : 'Update password'
              )}
            </button>
          </form>
        </div>

      </div>
    </FocusLayout>
  );
}
