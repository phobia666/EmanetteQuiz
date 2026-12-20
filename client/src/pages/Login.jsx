import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import PolyDecoration from '../components/PolyDecoration';

export default function Login() {
  const SERVER_URL = import.meta.env.VITE_SERVER_URL ||
    (import.meta.env.PROD ? window.location.origin : 'http://localhost:4000');
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [sessionInfo, setSessionInfo] = useState(null);

  useEffect(() => {
    let ignore = false;
    fetch(`${SERVER_URL}/api/admin/me`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!ignore) {
          if (data?.authenticated) {
            navigate('/admin', { replace: true });
            return;
          }
          setChecking(false);
        }
      })
      .catch(() => {
        if (!ignore) setChecking(false);
      });
    return () => {
      ignore = true;
    };
  }, [SERVER_URL, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');

    if (!password) {
      setError('Please enter the administrator password.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${SERVER_URL}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Login failed. Please try again.');
        setLoading(false);
        return;
      }
      setSessionInfo({ authenticated: true, expiresAt: data.expiresAt });
      setPassword('');
      navigate('/admin', { replace: true });
    } catch {
      setError('Unable to reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    setError('');
    try {
      await fetch(`${SERVER_URL}/api/admin/logout`, {
        method: 'POST',
        credentials: 'include',
      });
      setSessionInfo(null);
    } catch {
      setError('Failed to log out cleanly.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col relative overflow-hidden">
      <Navbar />

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 relative z-10">
        <div className="bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-6 sm:p-8 max-w-md w-full">
          {checking ? (
            <div className="flex flex-col items-center gap-3 py-8">
              <div className="w-8 h-8 border-3 border-[#0B7C68] border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-[#3F534D]">Checking host session...</p>
            </div>
          ) : sessionInfo?.authenticated ? (
            <div className="text-center space-y-5">
              <div className="w-14 h-14 rounded-2xl bg-[#E2F3ED] text-[#0B7C68] flex items-center justify-center mx-auto">
                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <div className="space-y-1.5">
                <h1 className="text-3xl font-light text-[#0E201A]">
                  Host <span className="font-bold wavy-underline">Active</span>
                </h1>
                <p className="text-sm text-[#3F534D]">
                  You hold the exclusive administrator session lock.
                </p>
              </div>
              {error && (
                <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-100 rounded-lg p-2.5">
                  {error}
                </p>
              )}
              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleLogout}
                  className="w-full min-h-[52px] bg-[#0B7C68] hover:bg-[#096655] disabled:opacity-60 text-white font-semibold rounded-xl py-3 transition-colors shadow-sm cursor-pointer"
                >
                  {loading ? 'Logging out...' : 'Log out & release lock'}
                </button>
                <Link
                  to="/"
                  className="block text-xs font-medium text-[#7B968F] hover:text-[#0B7C68]"
                >
                  Back to Home
                </Link>
              </div>
            </div>
          ) : (
            <div>
              <div className="mb-6">
                <span className="inline-block bg-[#E3F3ED] text-[#0B7C68] text-xs font-semibold px-3 py-1 rounded-full mb-3">
                  Single-Host Access
                </span>
                <h1 className="text-3xl font-light text-[#0E201A]">
                  Host <span className="font-bold wavy-underline">Login</span>
                </h1>
                <p className="text-sm text-[#3F534D] mt-2">
                  Sign in with your administrator password to host and control the live quiz.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-xs font-semibold text-[#0E201A] mb-1.5 uppercase tracking-wider"
                  >
                    Administrator Password
                  </label>
                  <div className="relative">
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter host password"
                      autoComplete="current-password"
                      className="w-full border border-[#7B968F] focus:border-[#26BA9A] focus:ring-2 focus:ring-[#26BA9A]/20 rounded-xl pl-4 pr-12 py-3 text-sm text-[#0E201A] placeholder:text-slate-400 outline-none transition-all"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#7B968F] hover:text-[#0B7C68] transition-colors cursor-pointer"
                    >
                      {showPassword ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                {error && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-100 rounded-lg p-2.5"
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[56px] bg-[#0B7C68] hover:bg-[#096655] disabled:opacity-60 text-white font-semibold rounded-xl py-3.5 transition-colors shadow-sm text-base flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    'Login'
                  )}
                </button>
              </form>
            </div>
          )}
        </div>
      </main>

      <PolyDecoration />
    </div>
  );
}
