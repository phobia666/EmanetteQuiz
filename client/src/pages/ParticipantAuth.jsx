import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import PolyDecoration from '../components/PolyDecoration';

export default function ParticipantAuth() {
  const SERVER_URL = import.meta.env.VITE_SERVER_URL ||
    (import.meta.env.PROD ? window.location.origin : 'http://localhost:4000');
  const navigate = useNavigate();

  const [checking, setChecking] = useState(true);
  const [name, setName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let ignore = false;
    fetch(`${SERVER_URL}/api/participant/me`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!ignore) {
          if (data?.authenticated) {
            navigate('/dashboard', { replace: true });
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
    if (busy) return;
    setError('');

    const trimmedName = name.trim();
    const normalizedRoll = rollNumber.trim().toUpperCase();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName) {
      setError('Please enter your full name.');
      return;
    }
    if (!normalizedRoll || !/^[A-Z0-9]+$/.test(normalizedRoll)) {
      setError('Roll number must contain only uppercase letters and numbers (no spaces or special characters).');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`${SERVER_URL}/api/participant/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: trimmedName,
          rollNumber: normalizedRoll,
          email: trimmedEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not sign in. Please check your details.');
        setBusy(false);
        return;
      }
      navigate('/dashboard', { replace: true });
    } catch {
      setError('Unable to connect to the server. Please try again.');
      setBusy(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-[100dvh] flex flex-col relative overflow-hidden">
        <Navbar />
        <main className="flex-1 flex items-center justify-center p-6 relative z-10">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-3 border-[#0B7C68] border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-[#3F534D] font-medium">Checking session...</p>
          </div>
        </main>
        <PolyDecoration />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col relative overflow-hidden">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-8 sm:py-14 flex items-center relative z-10">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-16 items-center">
          {/* Left Column */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 bg-[#E3F3ED] text-[#0B7C68] px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold tracking-wide">
              <span>Emanate Technical Event · Individual Quiz</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-light text-[#0E201A] tracking-tight leading-tight">
              Ready to play the <span className="font-bold wavy-underline">Quiz?</span>
            </h1>

            <p className="text-base sm:text-lg text-[#3F534D] max-w-xl leading-relaxed">
              Sign in with your details to access all 8 technical article quizzes. Attempt them in any order—each question is timed at 30 seconds.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <span className="bg-white/80 backdrop-blur-sm border border-slate-200/60 shadow-sm text-[#3F534D] text-xs sm:text-sm font-medium px-4 py-2 rounded-full">
                8 articles
              </span>
              <span className="bg-white/80 backdrop-blur-sm border border-slate-200/60 shadow-sm text-[#3F534D] text-xs sm:text-sm font-medium px-4 py-2 rounded-full">
                10 questions each
              </span>
              <span className="bg-white/80 backdrop-blur-sm border border-slate-200/60 shadow-sm text-[#3F534D] text-xs sm:text-sm font-medium px-4 py-2 rounded-full">
                30 sec per question
              </span>
            </div>
          </div>

          {/* Right Card */}
          <div className="lg:col-span-5 w-full">
            <div className="bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-6 sm:p-8">
              <h2 className="text-2xl font-bold text-[#0E201A] mb-6">
                Participant Sign In
              </h2>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="p-name"
                    className="block text-xs font-semibold text-[#0E201A] mb-1.5 uppercase tracking-wider"
                  >
                    Full name
                  </label>
                  <input
                    id="p-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    maxLength={80}
                    className="w-full border border-[#7B968F] focus:border-[#26BA9A] focus:ring-2 focus:ring-[#26BA9A]/20 rounded-xl px-4 py-3 text-sm text-[#0E201A] placeholder:text-slate-400 outline-none transition-all"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="p-roll"
                    className="block text-xs font-semibold text-[#0E201A] mb-1.5 uppercase tracking-wider"
                  >
                    Roll number
                  </label>
                  <input
                    id="p-roll"
                    type="text"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. U23CH001"
                    maxLength={60}
                    className="w-full border border-[#7B968F] focus:border-[#26BA9A] focus:ring-2 focus:ring-[#26BA9A]/20 rounded-xl px-4 py-3 text-sm text-[#0E201A] placeholder:text-slate-400 outline-none transition-all uppercase"
                    required
                  />
                  <p className="text-[11px] text-[#7B968F] mt-1">
                    Uppercase letters and numbers only (no spaces or symbols).
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="p-email"
                    className="block text-xs font-semibold text-[#0E201A] mb-1.5 uppercase tracking-wider"
                  >
                    Email address
                  </label>
                  <input
                    id="p-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    maxLength={120}
                    className="w-full border border-[#7B968F] focus:border-[#26BA9A] focus:ring-2 focus:ring-[#26BA9A]/20 rounded-xl px-4 py-3 text-sm text-[#0E201A] placeholder:text-slate-400 outline-none transition-all"
                    required
                  />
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
                  disabled={busy}
                  className="w-full min-h-[56px] bg-[#0B7C68] hover:bg-[#096655] disabled:opacity-60 text-white font-semibold rounded-xl py-3.5 transition-colors shadow-sm text-base mt-2 flex items-center justify-center cursor-pointer"
                >
                  {busy ? 'Entering Dashboard...' : 'Continue to Dashboard'}
                </button>

                <p className="text-xs text-center text-[#7B968F] pt-2">
                  Returning? Enter your same roll number and email to resume.
                </p>
              </form>
            </div>
          </div>
        </div>
      </main>

      <PolyDecoration />
    </div>
  );
}
