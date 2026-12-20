import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useFullscreen } from '../hooks/useFullscreen';
import { useCountdown } from '../hooks/useCountdown';
import { socket } from '../socket';
import Navbar from '../components/Navbar';
import PolyDecoration from '../components/PolyDecoration';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function ArticleQuiz() {
  const { quizId } = useParams();
  const navigate = useNavigate();
  const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:4000';
  const fullscreen = useFullscreen();

  const [phase, setPhase] = useState('loading'); // loading | ready | question | completed | error
  const [participant, setParticipant] = useState(null);
  const [articleMeta, setArticleMeta] = useState(null);
  const [attemptState, setAttemptState] = useState(null);
  const [localAnswer, setLocalAnswer] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [integrityWarning, setIntegrityWarning] = useState('');
  const wasFullscreenRef = useRef(false);
  const advancingRef = useRef(false);

  const logViolation = useCallback(
    async (eventType, detail, warningMsg) => {
      if (warningMsg) {
        setIntegrityWarning(warningMsg);
      }
      if (!attemptState?.attemptId) return;
      try {
        await fetch(
          `${SERVER_URL}/api/attempts/${attemptState.attemptId}/violation`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ eventType, detail }),
          }
        );
      } catch {
        // best-effort audit log
      }
    },
    [attemptState?.attemptId, SERVER_URL]
  );

  const applyAttemptData = useCallback((data) => {
    if (data?.completed) {
      setAttemptState(data);
      setPhase('completed');
      advancingRef.current = false;
      return;
    }

    const offset = data.question?.serverNow
      ? data.question.serverNow - Date.now()
      : 0;

    setAttemptState({
      ...data,
      question: { ...data.question, offset },
    });
    setLocalAnswer(data.currentAnswer ?? null);
    advancingRef.current = false;
    setPhase('question');
  }, []);

  // Load participant + article metadata on mount; resume if in_progress
  useEffect(() => {
    let ignore = false;

    async function init() {
      try {
        const [meRes, artRes] = await Promise.all([
          fetch(`${SERVER_URL}/api/participant/me`, { credentials: 'include' }),
          fetch(`${SERVER_URL}/api/articles`, { credentials: 'include' }),
        ]);
        if (meRes.status === 401 || artRes.status === 401) {
          if (!ignore) navigate('/', { replace: true });
          return;
        }
        const meData = await meRes.json();
        const data = await artRes.json();
        if (!ignore) setParticipant(meData.participant);

        const art = (data.articles || []).find(
          (a) => String(a.quizId) === String(quizId)
        );
        if (!art) {
          if (!ignore) {
            setError('Article quiz not found.');
            setPhase('error');
          }
          return;
        }

        if (art.status === 'completed') {
          if (!ignore) {
            setArticleMeta(art);
            setPhase('completed');
          }
          return;
        }

        if (art.status === 'in_progress' && art.attemptId) {
          const attRes = await fetch(`${SERVER_URL}/api/attempts/${art.attemptId}`, {
            credentials: 'include',
          });
          if (attRes.ok) {
            const attData = await attRes.json();
            if (!ignore) applyAttemptData(attData);
            return;
          }
        }

        if (!ignore) {
          setArticleMeta(art);
          setPhase('ready');
        }
      } catch {
        if (!ignore) {
          setError('Unable to load quiz. Please try again.');
          setPhase('error');
        }
      }
    }

    init();
    return () => {
      ignore = true;
    };
  }, [quizId, SERVER_URL, navigate, applyAttemptData]);

  // Keep online presence active while inside the quiz runner
  useEffect(() => {
    if (!participant) return;
    const emitOnline = () => socket.emit('participant:online', () => {});
    socket.on('connect', emitOnline);
    if (socket.connected) emitOnline();
    else socket.connect();

    const hb = setInterval(() => {
      if (socket.connected) socket.emit('participant:heartbeat', () => {});
    }, 20000);

    return () => {
      clearInterval(hb);
      socket.off('connect', emitOnline);
    };
  }, [participant]);

  // Anti-cheating & browser-level deterrents during active quiz question phase
  useEffect(() => {
    if (phase !== 'question') return;

    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };

    const onCopyCutPaste = (e) => {
      e.preventDefault();
      logViolation(
        `${e.type}_attempt`,
        `Blocked ${e.type} during question`,
        'Copying or pasting quiz content is prohibited.'
      );
    };

    const onBeforePrint = () => {
      logViolation(
        'print_attempt',
        'Print dialog triggered',
        'Printing quiz content is prohibited.'
      );
    };

    const onKeyDown = (e) => {
      const key = e.key?.toLowerCase();
      const isCtrlOrCmd = e.ctrlKey || e.metaKey;

      if (e.key === 'PrintScreen') {
        e.preventDefault();
        logViolation(
          'screenshot_key',
          'PrintScreen key pressed',
          'Screenshots and screen capture are prohibited during the quiz.'
        );
        return;
      }

      if (
        isCtrlOrCmd &&
        (['p', 's', 'c', 'x', 'u'].includes(key) ||
          (e.shiftKey && ['i', 'j', 'c', 's'].includes(key)))
      ) {
        e.preventDefault();
        logViolation(
          'shortcut_attempt',
          `Blocked shortcut ${isCtrlOrCmd ? 'Ctrl+' : ''}${e.shiftKey ? 'Shift+' : ''}${key}`,
          'Keyboard shortcuts for copying, printing, or developer tools are disabled.'
        );
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        logViolation(
          'visibility_hidden',
          `Tab hidden at ${new Date().toISOString()}`,
          'Tab switch or window minimization was detected and recorded. Stay on the quiz screen.'
        );
      }
    };

    const onWindowBlur = () => {
      logViolation(
        'window_blur',
        `Window focus lost at ${new Date().toISOString()}`,
        'Window focus loss was detected and recorded. Please keep this window focused.'
      );
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('copy', onCopyCutPaste);
    document.addEventListener('cut', onCopyCutPaste);
    document.addEventListener('paste', onCopyCutPaste);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);

    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('copy', onCopyCutPaste);
      document.removeEventListener('cut', onCopyCutPaste);
      document.removeEventListener('paste', onCopyCutPaste);
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [phase, logViolation]);

  // Track fullscreen exits during active quiz
  useEffect(() => {
    if (phase !== 'question') {
      wasFullscreenRef.current = fullscreen.isFullscreen;
      return;
    }
    if (wasFullscreenRef.current && !fullscreen.isFullscreen) {
      logViolation(
        'fullscreen_exit',
        `Exited fullscreen at ${new Date().toISOString()}`,
        'You exited full-screen mode. This event has been recorded. Please return to full screen.'
      );
    }
    wasFullscreenRef.current = fullscreen.isFullscreen;
  }, [phase, fullscreen.isFullscreen, logViolation]);

  // Exit fullscreen on completion
  useEffect(() => {
    if (phase === 'completed') {
      fullscreen.exit();
    }
  }, [phase, fullscreen]);

  const handleStartQuiz = async () => {
    if (busy) return;
    setBusy(true);
    setError('');

    await fullscreen.enter();

    try {
      const res = await fetch(`${SERVER_URL}/api/articles/${quizId}/attempt`, {
        method: 'POST',
        credentials: 'include',
      });
      if (res.status === 401) {
        navigate('/', { replace: true });
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not start quiz.');
        setBusy(false);
        return;
      }
      applyAttemptData(data);
    } catch {
      setError('Connection error while starting quiz.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdvance = useCallback(async () => {
    if (!attemptState?.attemptId || advancingRef.current) return;
    advancingRef.current = true;
    setBusy(true);

    try {
      const res = await fetch(
        `${SERVER_URL}/api/attempts/${attemptState.attemptId}/next`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ questionId: attemptState.question?.id ?? null }),
        }
      );
      if (res.status === 401) {
        navigate('/', { replace: true });
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not advance question.');
        advancingRef.current = false;
      } else {
        applyAttemptData(data);
      }
    } catch {
      setError('Network error while advancing. Retrying...');
      advancingRef.current = false;
    } finally {
      setBusy(false);
    }
  }, [attemptState?.attemptId, attemptState?.question?.id, SERVER_URL, navigate, applyAttemptData]);

  // Server-synced 30s countdown timer
  const timer = useCountdown(
    phase === 'question' ? attemptState?.question?.questionEndsAt || attemptState?.question?.endsAt : null,
    phase === 'question' ? attemptState?.question?.offset : 0,
    attemptState?.question?.limitSec || 30
  );

  // Automatic advancement at 0s (brief 450ms visual transition)
  useEffect(() => {
    if (phase === 'question' && timer.isEnded && !advancingRef.current) {
      const t = setTimeout(() => {
        handleAdvance();
      }, 450);
      return () => clearTimeout(t);
    }
  }, [phase, timer.isEnded, handleAdvance]);

  const sendAnswer = async (value) => {
    if (!attemptState?.attemptId || timer.isEnded) return;
    try {
      await fetch(`${SERVER_URL}/api/attempts/${attemptState.attemptId}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          answer: value,
          questionId: attemptState.question?.id ?? null,
        }),
      });
    } catch {
      // ignore transient errors; latest click or expiry reconciles
    }
  };

  const handleSelectOption = (optionId) => {
    if (phase !== 'question' || timer.isEnded) return;
    const updated = [Number(optionId)];
    setLocalAnswer(updated);
    sendAnswer(updated);
  };

  if (phase === 'loading') {
    return (
      <div className="min-h-[100dvh] flex flex-col relative overflow-hidden">
        <Navbar />
        <main className="flex-1 flex items-center justify-center p-6 relative z-10">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-3 border-[#0B7C68] border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-[#3F534D] font-medium">Preparing quiz...</p>
          </div>
        </main>
        <PolyDecoration />
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <div className="min-h-[100dvh] flex flex-col relative overflow-hidden">
        <Navbar />
        <main className="flex-1 flex items-center justify-center p-6 relative z-10">
          <div className="bg-white rounded-[20px] p-8 max-w-md w-full text-center shadow-xl border border-slate-100 space-y-4">
            <h2 className="text-2xl font-bold text-[#0E201A]">Unable to Open Quiz</h2>
            <p className="text-sm text-[#3F534D]">{error}</p>
            <Link
              to="/dashboard"
              className="inline-block bg-[#0B7C68] hover:bg-[#096655] text-white px-6 py-2.5 rounded-xl font-semibold text-sm transition-colors"
            >
              Back to Dashboard
            </Link>
          </div>
        </main>
        <PolyDecoration />
      </div>
    );
  }

  // Pre-quiz Instructions & Integrity Notice
  if (phase === 'ready' && articleMeta) {
    const numLabel = String(articleMeta.articleNumber).padStart(2, '0');
    return (
      <div className="min-h-[100dvh] flex flex-col relative overflow-hidden">
        <Navbar />
        <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-8 py-8 sm:py-14 flex items-center relative z-10">
          <div className="bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-6 sm:p-10 w-full space-y-6">
            <div className="space-y-2">
              <span className="inline-block bg-[#E3F3ED] text-[#0B7C68] text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full">
                Article {numLabel}
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#0E201A] leading-snug">
                {articleMeta.title}
              </h1>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="bg-[#F8FAF9] rounded-2xl p-4 border border-slate-200/60">
                <div className="text-2xl font-bold text-[#0F9579]">
                  {articleMeta.totalQuestions}
                </div>
                <div className="text-xs text-[#3F534D] font-medium">Questions</div>
              </div>
              <div className="bg-[#F8FAF9] rounded-2xl p-4 border border-slate-200/60">
                <div className="text-2xl font-bold text-[#0F9579]">
                  {articleMeta.timePerQuestion}s
                </div>
                <div className="text-xs text-[#3F534D] font-medium">Per question</div>
              </div>
              <div className="bg-[#F8FAF9] rounded-2xl p-4 border border-slate-200/60">
                <div className="text-2xl font-bold text-[#0F9579]">1</div>
                <div className="text-xs text-[#3F534D] font-medium">Attempt only</div>
              </div>
            </div>

            <div className="space-y-2 text-sm text-[#3F534D] bg-[#F8FAF9] rounded-2xl p-5 border border-slate-200/60">
              <p>• Each question has a strict 30-second timer synchronized with the server.</p>
              <p>• Select an option to save it. You can change your choice until the timer ends.</p>
              <p>• When the timer reaches 0, your selection locks and the next question loads automatically.</p>
              <p>• Scores and correct answers are private and are not shown after completion.</p>
            </div>

            <div className="bg-amber-50 border border-amber-200/80 rounded-2xl p-4 text-xs sm:text-sm text-amber-900 space-y-1">
              <p className="font-bold">Event Integrity Notice</p>
              <p>
                Screenshots, screen recording, copying, and sharing quiz questions are strictly prohibited. Tab switches, focus loss, and full-screen exits are monitored and logged.
              </p>
            </div>

            {error && (
              <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-100 rounded-lg p-3">
                {error}
              </p>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
              <Link
                to="/dashboard"
                className="w-full sm:w-auto text-center px-6 py-3.5 rounded-xl border border-slate-300 text-sm font-semibold text-[#3F534D] hover:bg-slate-50"
              >
                Back to Dashboard
              </Link>
              <button
                type="button"
                disabled={busy}
                onClick={handleStartQuiz}
                className="w-full sm:w-auto min-h-[56px] px-8 bg-[#0B7C68] hover:bg-[#096655] disabled:opacity-60 text-white font-semibold rounded-xl text-base transition-colors shadow-sm cursor-pointer"
              >
                {busy ? 'Starting...' : 'Start Article Quiz'}
              </button>
            </div>
          </div>
        </main>
        <PolyDecoration />
      </div>
    );
  }

  // Dedicated Completion Screen (zero scores/answers)
  if (phase === 'completed') {
    const title = attemptState?.quiz?.title || articleMeta?.title || 'Article Quiz';
    return (
      <div className="min-h-[100dvh] flex flex-col relative overflow-hidden select-none">
        <Navbar />
        <main className="flex-1 max-w-xl w-full mx-auto px-4 sm:px-8 py-12 sm:py-20 flex items-center justify-center relative z-10">
          <div className="bg-white rounded-[20px] p-8 sm:p-12 w-full text-center shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 space-y-6">
            <div className="w-16 h-16 rounded-full bg-[#E2F3ED] text-[#0B7C68] flex items-center justify-center mx-auto shadow-sm">
              <svg className="w-9 h-9" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
              </svg>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-widest text-[#0F9579]">
                {title}
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold text-[#0E201A] tracking-tight">
                QUIZ COMPLETED
              </h1>
            </div>

            <div className="space-y-2 text-[#3F534D] text-base leading-relaxed">
              <p className="font-semibold text-[#0E201A]">
                Your quiz has been successfully marked as complete.
              </p>
              <p className="text-sm">Your choices have been recorded.</p>
              <p className="text-sm">Thank you for participating.</p>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <Link
                to="/dashboard"
                className="inline-block bg-[#0B7C68] hover:bg-[#096655] text-white px-8 py-3.5 rounded-xl font-semibold text-sm transition-colors shadow-sm"
              >
                Return to Dashboard
              </Link>
            </div>
          </div>
        </main>
        <PolyDecoration />
      </div>
    );
  }

  // Active Question Screen (Distraction-free, fullscreen, watermarked, auto-advance at 30s)
  const q = attemptState?.question;
  const quiz = attemptState?.quiz;
  const currentIndex = q?.index ?? 0;
  const totalCount = q?.total ?? 10;
  const isLocked = timer.isEnded || busy;
  const rollWatermark = participant?.rollNumber || 'LIVEQUIZ';

  const timerRadius = 24;
  const timerCircumference = 2 * Math.PI * timerRadius;
  const timerStrokeDashoffset = timerCircumference * (1 - timer.progressRatio);

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        logViolation(
          'context_menu',
          'Right-click menu blocked',
          'Right-click is disabled during the quiz.'
        );
      }}
      className="quiz-protected min-h-[100dvh] flex flex-col justify-between p-4 sm:p-8 relative overflow-hidden select-none"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
    >
      {/* Subtle Roll Number Watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-20 overflow-hidden opacity-[0.045] flex flex-wrap items-center justify-around gap-16 -rotate-12 scale-125"
      >
        {Array.from({ length: 12 }).map((_, idx) => (
          <span
            key={idx}
            className="text-2xl sm:text-3xl font-extrabold tracking-widest text-[#0E201A]"
          >
            {rollWatermark}
          </span>
        ))}
      </div>

      {/* Return to fullscreen pill */}
      {!fullscreen.isFullscreen && (
        <button
          type="button"
          onClick={fullscreen.enter}
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-[#0B7C68] hover:bg-[#096655] text-white text-xs font-semibold px-4 py-2 rounded-full shadow-lg flex items-center gap-2 cursor-pointer"
        >
          <span>Tap to return to full screen</span>
        </button>
      )}

      {/* Integrity Warning Banner */}
      {integrityWarning && (
        <div
          role="status"
          className="max-w-4xl w-full mx-auto mt-10 sm:mt-8 mb-2 bg-amber-50 border border-amber-300 text-amber-900 text-xs sm:text-sm font-medium rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 relative z-30 shadow-sm"
        >
          <span>{integrityWarning}</span>
          <button
            type="button"
            onClick={() => setIntegrityWarning('')}
            className="text-xs font-bold text-amber-800 hover:underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Header */}
      <div className="max-w-4xl w-full mx-auto flex items-center justify-between gap-4 relative z-10 pt-2">
        <div className="space-y-2.5 min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="w-5 h-5 rounded-md bg-[#26BA9A] shrink-0" />
            <span className="text-sm sm:text-base text-[#0E201A] font-medium">
              Question <strong className="font-extrabold">{currentIndex + 1}</strong> of {totalCount}
            </span>
          </div>

          <div className="flex items-center gap-1.5 w-48 sm:w-64">
            {Array.from({ length: totalCount }).map((_, i) => (
              <div
                key={i}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  i <= currentIndex ? 'bg-[#0B7C68]' : 'bg-[#C9DAD4]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Circular 30s Timer */}
        <div className="relative w-14 h-14 sm:w-16 sm:h-16 flex items-center justify-center shrink-0">
          <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 60 60">
            <circle
              cx="30"
              cy="30"
              r={timerRadius}
              className="stroke-slate-200/70"
              strokeWidth="4.5"
              fill="none"
            />
            <circle
              cx="30"
              cy="30"
              r={timerRadius}
              className={`transition-all duration-100 ease-linear ${
                timer.isWarning || timer.isEnded ? 'stroke-[#EF4444]' : 'stroke-[#26BA9A]'
              }`}
              strokeWidth="4.5"
              strokeDasharray={timerCircumference}
              strokeDashoffset={timerStrokeDashoffset}
              strokeLinecap="round"
              fill="none"
            />
          </svg>
          <span
            className={`absolute font-bold text-lg sm:text-xl ${
              timer.isWarning || timer.isEnded ? 'text-[#EF4444]' : 'text-[#0F9579]'
            }`}
          >
            {Math.max(0, timer.secondsDisplay)}
          </span>
        </div>
      </div>

      {/* Question Card */}
      <div className="max-w-4xl w-full mx-auto my-auto py-6 relative z-10 space-y-5">
        <div className="bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-6 sm:p-10">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span className="bg-[#0B7C68] text-white text-xs font-semibold px-3 py-1 rounded-full">
              Article {String(quiz?.articleNumber || 1).padStart(2, '0')}
            </span>
            <span className="bg-[#E3F3ED] text-[#0B7C68] text-xs font-semibold px-3 py-1 rounded-full">
              {quiz?.title}
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl md:text-3xl font-bold text-[#0E201A] leading-snug mb-8">
            {q?.text}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {q?.options?.map((opt, idx) => {
              const letter = LETTERS[idx] || `${idx + 1}`;
              const isSelected = Array.isArray(localAnswer)
                ? localAnswer.includes(Number(opt.id))
                : false;

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isLocked}
                  onClick={() => handleSelectOption(opt.id)}
                  className={`min-h-[56px] py-3.5 px-4 rounded-xl text-left flex items-center justify-between border transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-70 ${
                    isSelected
                      ? 'bg-[#E2F3ED] border-[#32907E] border-2 shadow-sm'
                      : 'bg-white border-[#7B968F] hover:border-[#32907E]/70 hover:bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 pr-2">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
                        isSelected
                          ? 'bg-[#0B7C68] text-white'
                          : 'bg-[#EEF4F2] text-[#3F534D]'
                      }`}
                    >
                      {letter}
                    </div>
                    <span className="text-sm sm:text-base font-medium text-[#0E201A]">
                      {opt.label}
                    </span>
                  </div>

                  {isSelected && (
                    <div className="w-5 h-5 rounded-full bg-[#0B7C68] flex items-center justify-center text-white shrink-0">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Status Footer */}
        <div className="text-center">
          <p className="text-xs sm:text-sm font-medium text-[#3F534D]">
            {timer.isEnded
              ? currentIndex === totalCount - 1
                ? "Time's up! Finalizing your quiz..."
                : "Time's up! Loading next question..."
              : 'You can change your choice until the timer ends. Next question loads automatically.'}
          </p>
        </div>
      </div>

      <div className="h-4" />
      <PolyDecoration />
    </div>
  );
}
