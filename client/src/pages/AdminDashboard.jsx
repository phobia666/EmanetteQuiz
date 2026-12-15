import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { socket } from '../socket';
import { useCountdown } from '../hooks/useCountdown';
import Navbar from '../components/Navbar';
import PolyDecoration from '../components/PolyDecoration';

export default function AdminDashboard() {
  const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:4000';
  const navigate = useNavigate();

  const [authChecked, setAuthChecked] = useState(false);
  const [quizzes, setQuizzes] = useState([]);
  const [selectedQuizId, setSelectedQuizId] = useState('');
  const [creating, setCreating] = useState(false);

  const [sessionCode, setSessionCode] = useState('');
  const [sessionState, setSessionState] = useState(null);
  const [playersList, setPlayersList] = useState([]);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [leaderboard, setLeaderboard] = useState([]);

  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState('');
  const [copiedType, setCopiedType] = useState('');
  const [showEndConfirm, setShowEndConfirm] = useState(false);

  const redirectToLogin = useCallback(() => {
    navigate('/login', { replace: true });
  }, [navigate]);

  const handleAuthFailure = useCallback(
    (msg) => {
      setError(msg || 'Your administrator session has expired.');
      setTimeout(() => redirectToLogin(), 900);
    },
    [redirectToLogin]
  );

  // Verify admin session on page load & load quizzes + active session
  useEffect(() => {
    let ignore = false;

    async function init() {
      try {
        const meRes = await fetch(`${SERVER_URL}/api/admin/me`, {
          credentials: 'include',
        });
        if (!meRes.ok) {
          if (!ignore) redirectToLogin();
          return;
        }

        const [quizzesRes, activeRes] = await Promise.all([
          fetch(`${SERVER_URL}/api/admin/quizzes`, { credentials: 'include' }),
          fetch(`${SERVER_URL}/api/admin/sessions/active`, {
            credentials: 'include',
          }),
        ]);

        if (quizzesRes.status === 401 || activeRes.status === 401) {
          if (!ignore) redirectToLogin();
          return;
        }

        const quizzesData = await quizzesRes.json();
        const activeData = await activeRes.json();

        if (!ignore) {
          const list = quizzesData.quizzes || [];
          setQuizzes(list);
          if (list.length > 0) {
            const emanate = list.find((q) =>
              q.title.toLowerCase().includes('emanate')
            );
            setSelectedQuizId(String((emanate || list[0]).id));
          }
          if (activeData?.code) {
            setSessionCode(activeData.code);
          }
          setAuthChecked(true);
        }
      } catch {
        if (!ignore) redirectToLogin();
      }
    }

    init();
    return () => {
      ignore = true;
    };
  }, [SERVER_URL, redirectToLogin]);

  // Fetch final leaderboard when phase reaches 'finished'
  const fetchLeaderboard = useCallback(
    async (code) => {
      if (!code) return;
      try {
        const res = await fetch(
          `${SERVER_URL}/api/admin/sessions/${code}/leaderboard`,
          { credentials: 'include' }
        );
        if (res.status === 401) {
          handleAuthFailure('Administrator session expired.');
          return;
        }
        if (res.ok) {
          const data = await res.json();
          setLeaderboard(data.leaderboard || []);
        }
      } catch {
        // ignore transient errors
      }
    },
    [SERVER_URL, handleAuthFailure]
  );

  // Socket.io connection & live monitoring when sessionCode is active
  useEffect(() => {
    if (!authChecked || !sessionCode) return;

    const joinAdminRoom = () => {
      socket.emit('admin:join', { code: sessionCode }, (res) => {
        if (res?.ok) {
          setSessionState(res.state);
          setError('');
          if (res.state?.phase === 'question') {
            setAnsweredCount(res.state.answeredCount ?? 0);
          } else if (res.state?.phase === 'result') {
            setAnsweredCount(res.state.result?.answeredCount ?? 0);
          } else {
            setAnsweredCount(0);
          }
          if (res.state?.phase === 'finished') {
            fetchLeaderboard(sessionCode);
          }
        } else {
          const msg = res?.error || 'Failed to attach to session';
          setError(msg);
          if (msg.toLowerCase().includes('unauthorized') || msg.toLowerCase().includes('expired')) {
            handleAuthFailure(msg);
          }
        }
      });
    };

    const onLobbyUpdate = ({ count, players }) => {
      setPlayersList(players || []);
      setSessionState((prev) =>
        prev ? { ...prev, playerCount: count } : prev
      );
    };

    const onLobbyCount = ({ count }) => {
      setSessionState((prev) =>
        prev ? { ...prev, playerCount: count } : prev
      );
    };

    const onCountdown = (data) => {
      const offset = data.serverNow - Date.now();
      setSessionState((prev) => ({
        ...prev,
        phase: 'countdown',
        countdown: { ...data, offset },
      }));
    };

    const onCategoryTransition = (data) => {
      const offset = data.serverNow - Date.now();
      setAnsweredCount(0);
      setSessionState((prev) => ({
        ...prev,
        phase: 'category_transition',
        category: data.category,
        categoryTransition: { ...data, offset },
      }));
    };

    const onQuestionShow = (q) => {
      const offset = q.serverNow - Date.now();
      setAnsweredCount(0);
      setSessionState((prev) => ({
        ...prev,
        phase: 'question',
        category: q.category || prev?.category,
        question: { ...q, offset },
      }));
    };

    const onAnswersCount = ({ answered, total }) => {
      setAnsweredCount(answered);
      setSessionState((prev) =>
        prev ? { ...prev, playerCount: total } : prev
      );
    };

    const onQuestionResult = (r) => {
      const offset = (r.serverNow || Date.now()) - Date.now();
      setAnsweredCount(r.answeredCount ?? 0);
      setSessionState((prev) => ({
        ...prev,
        phase: 'result',
        category: r.category || prev?.category,
        result: { ...r, offset },
      }));
    };

    const onFinished = () => {
      setSessionState((prev) => ({
        ...prev,
        phase: 'finished',
      }));
      fetchLeaderboard(sessionCode);
    };

    socket.on('connect', joinAdminRoom);
    socket.on('lobby:update', onLobbyUpdate);
    socket.on('lobby:count', onLobbyCount);
    socket.on('session:countdown', onCountdown);
    socket.on('session:category_transition', onCategoryTransition);
    socket.on('question:show', onQuestionShow);
    socket.on('answers:count', onAnswersCount);
    socket.on('question:result', onQuestionResult);
    socket.on('session:finished', onFinished);

    // Reconnect socket so the handshake carries the fresh HttpOnly admin cookie
    if (socket.connected) {
      socket.disconnect();
    }
    socket.connect();

    return () => {
      socket.off('connect', joinAdminRoom);
      socket.off('lobby:update', onLobbyUpdate);
      socket.off('lobby:count', onLobbyCount);
      socket.off('session:countdown', onCountdown);
      socket.off('session:category_transition', onCategoryTransition);
      socket.off('question:show', onQuestionShow);
      socket.off('answers:count', onAnswersCount);
      socket.off('question:result', onQuestionResult);
      socket.off('session:finished', onFinished);
    };
  }, [authChecked, sessionCode, fetchLeaderboard, handleAuthFailure]);

  // Create new session
  const handleCreateSession = async () => {
    if (creating || !selectedQuizId) return;
    setCreating(true);
    setError('');
    setLeaderboard([]);
    setPlayersList([]);
    setAnsweredCount(0);

    try {
      const res = await fetch(`${SERVER_URL}/api/admin/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ quizId: Number(selectedQuizId) }),
      });
      if (res.status === 401) {
        handleAuthFailure('Administrator session expired.');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Failed to create session.');
      } else {
        setSessionCode(data.code);
      }
    } catch {
      setError('Network error while creating session.');
    } finally {
      setCreating(false);
    }
  };

  // Emit admin socket action
  const emitAdminAction = (eventName) => {
    if (actionBusy || !sessionCode) return;
    setActionBusy(true);
    setError('');
    socket.emit(eventName, (res) => {
      setActionBusy(false);
      if (!res?.ok) {
        const msg = res?.error || `Failed to run ${eventName}`;
        setError(msg);
        if (
          msg.toLowerCase().includes('unauthorized') ||
          msg.toLowerCase().includes('expired')
        ) {
          handleAuthFailure(msg);
        }
      }
    });
  };

  const handleLogout = async () => {
    try {
      await fetch(`${SERVER_URL}/api/admin/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      redirectToLogin();
    }
  };

  const copyText = async (text, type) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(''), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  // Live timer for countdown / category_transition / question
  const phase = sessionState?.phase || 'idle';
  const activeTarget =
    phase === 'countdown'
      ? sessionState?.countdown?.startsAt
      : phase === 'category_transition'
      ? sessionState?.categoryTransition?.endsAt
      : phase === 'question'
      ? sessionState?.question?.endsAt
      : null;

  const activeOffset =
    phase === 'countdown'
      ? sessionState?.countdown?.offset ?? 0
      : phase === 'category_transition'
      ? sessionState?.categoryTransition?.offset ?? 0
      : phase === 'question'
      ? sessionState?.question?.offset ?? 0
      : 0;

  const activeDuration =
    phase === 'countdown'
      ? 5
      : phase === 'category_transition'
      ? sessionState?.categoryTransition?.durationSec ?? 8
      : sessionState?.question?.limitSec ?? 15;

  const timer = useCountdown(activeTarget, activeOffset, activeDuration);

  if (!authChecked) {
    return (
      <div className="min-h-[100dvh] flex flex-col relative overflow-hidden">
        <Navbar />
        <main className="flex-1 flex items-center justify-center p-6 relative z-10">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-3 border-[#0B7C68] border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-[#3F534D] font-medium">
              Verifying administrator session...
            </p>
          </div>
        </main>
        <PolyDecoration />
      </div>
    );
  }

  const joinUrl = sessionCode
    ? `${window.location.origin}/join/${sessionCode}`
    : '';

  const quizTitle = sessionState?.quiz?.title || 'No active session';
  const totalQuestions = sessionState?.quiz?.totalQuestions ?? 50;
  const playerCount = sessionState?.playerCount ?? 0;

  const currentQuestionObj =
    phase === 'question'
      ? sessionState?.question
      : phase === 'result'
      ? sessionState?.result
      : null;

  const currentQuestionNum =
    currentQuestionObj?.index !== undefined
      ? currentQuestionObj.index + 1
      : phase === 'category_transition' &&
        sessionState?.categoryTransition?.questionIndex !== undefined
      ? sessionState.categoryTransition.questionIndex + 1
      : 0;

  const currentCategory =
    sessionState?.category ||
    currentQuestionObj?.category ||
    sessionState?.categoryTransition?.category ||
    null;

  const sessionStatus =
    phase === 'idle'
      ? 'Not Created'
      : phase === 'lobby'
      ? 'Lobby'
      : phase === 'finished'
      ? 'Finished'
      : 'Live';

  return (
    <div className="min-h-[100dvh] flex flex-col relative overflow-hidden">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-10 relative z-10 space-y-6">
        {/* Top Bar: Title + Session Creation / Logout */}
        <div className="bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <span className="inline-block bg-[#E3F3ED] text-[#0B7C68] text-xs font-semibold px-3 py-1 rounded-full mb-2">
              Host Control Center
            </span>
            <h1 className="text-2xl sm:text-3xl font-light text-[#0E201A]">
              Administrator <span className="font-bold wavy-underline">Dashboard</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Select quiz"
              value={selectedQuizId}
              onChange={(e) => setSelectedQuizId(e.target.value)}
              className="border border-[#7B968F] rounded-xl px-3.5 py-2.5 text-sm text-[#0E201A] bg-white focus:border-[#26BA9A] outline-none"
            >
              {quizzes.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title} ({q.total_questions} Qs)
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={creating || !selectedQuizId}
              onClick={handleCreateSession}
              className="bg-[#0B7C68] hover:bg-[#096655] disabled:opacity-50 text-white font-semibold text-sm px-5 py-2.5 rounded-xl transition-colors shadow-sm cursor-pointer"
            >
              {creating ? 'Creating...' : 'Create Session'}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="border border-slate-300 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 text-[#3F534D] font-semibold text-sm px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
            >
              Logout
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium rounded-2xl p-4"
          >
            {error}
          </div>
        )}

        {/* Overview Stat Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white rounded-[20px] p-5 shadow-sm border border-slate-100">
            <div className="text-xs font-semibold text-[#7B968F] uppercase tracking-wider mb-1">
              Session Code & Status
            </div>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-bold text-[#0F9579] tracking-wider">
                {sessionCode || '—'}
              </span>
              <span className="bg-[#E3F3ED] text-[#0B7C68] text-xs font-semibold px-2.5 py-0.5 rounded-full">
                {sessionStatus}
              </span>
            </div>
            <div className="text-xs text-[#3F534D] mt-1 truncate">
              {quizTitle}
            </div>
          </div>

          <div className="bg-white rounded-[20px] p-5 shadow-sm border border-slate-100">
            <div className="text-xs font-semibold text-[#7B968F] uppercase tracking-wider mb-1">
              Current Phase
            </div>
            <div className="text-xl sm:text-2xl font-bold text-[#0E201A] capitalize">
              {phase.replace('_', ' ')}
            </div>
            {activeTarget && (
              <div className="text-xs font-semibold text-[#0F9579] mt-1">
                Timer: {Math.max(0, timer.secondsDisplay)}s remaining
              </div>
            )}
          </div>

          <div className="bg-white rounded-[20px] p-5 shadow-sm border border-slate-100">
            <div className="text-xs font-semibold text-[#7B968F] uppercase tracking-wider mb-1">
              Question Progress
            </div>
            <div className="text-2xl font-bold text-[#0F9579]">
              {currentQuestionNum} <span className="text-base font-medium text-[#3F534D]">/ {totalQuestions}</span>
            </div>
            <div className="text-xs text-[#3F534D] mt-1 truncate">
              {currentCategory
                ? `Cat ${currentCategory.position}/${currentCategory.totalCategories}: ${currentCategory.title}`
                : 'No category active'}
            </div>
          </div>

          <div className="bg-white rounded-[20px] p-5 shadow-sm border border-slate-100">
            <div className="text-xs font-semibold text-[#7B968F] uppercase tracking-wider mb-1">
              Participants & Answers
            </div>
            <div className="text-2xl font-bold text-[#0F9579]">
              {playerCount} <span className="text-sm font-medium text-[#3F534D]">joined</span>
            </div>
            <div className="text-xs text-[#3F534D] mt-1">
              Answered current: <strong>{answeredCount}</strong> / {playerCount}
            </div>
          </div>
        </div>

        {/* Main 2-Column Area */}
        {sessionCode ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Session Join Info & QR */}
            <div className="lg:col-span-5 bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-[#0E201A]">
                  Participant Join Details
                </h2>
                <span className="text-xs font-semibold bg-[#EEF4F2] text-[#3F534D] px-3 py-1 rounded-full">
                  {playerCount} connected
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-5 bg-[#F8FAF9] rounded-2xl p-4 border border-slate-200/60">
                <div className="bg-white p-3 rounded-xl shadow-sm border border-slate-100 shrink-0">
                  <QRCodeSVG value={joinUrl} size={132} />
                </div>

                <div className="space-y-2.5 text-center sm:text-left min-w-0 flex-1">
                  <div>
                    <div className="text-xs text-[#7B968F] font-semibold uppercase">
                      Session Code
                    </div>
                    <div className="text-3xl font-extrabold text-[#0B7C68] tracking-widest">
                      {sessionCode}
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                    <button
                      type="button"
                      onClick={() => copyText(sessionCode, 'code')}
                      className="bg-[#E3F3ED] hover:bg-[#d2ece3] text-[#0B7C68] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      {copiedType === 'code' ? 'Copied Code!' : 'Copy Code'}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText(joinUrl, 'url')}
                      className="bg-white border border-[#7B968F] hover:border-[#0B7C68] text-[#0E201A] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      {copiedType === 'url' ? 'Copied URL!' : 'Copy Join URL'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="text-xs text-[#3F534D] space-y-1">
                <p className="font-semibold text-[#0E201A]">Joining instructions:</p>
                <p className="break-all">
                  Participants scan the QR code or open{' '}
                  <a
                    href={joinUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#0B7C68] font-semibold underline"
                  >
                    {joinUrl}
                  </a>
                </p>
              </div>

              {playersList.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs font-semibold text-[#7B968F] uppercase tracking-wider mb-2">
                    Connected Players ({playersList.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                    {playersList.map((name, idx) => (
                      <span
                        key={`${name}-${idx}`}
                        className="bg-[#EEF4F2] text-[#0E201A] text-xs font-medium px-2.5 py-1 rounded-full"
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Host Controls & Live Preview */}
            <div className="lg:col-span-7 space-y-6">
              {/* Controls Card */}
              <div className="bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-6 space-y-5">
                <h2 className="text-lg font-bold text-[#0E201A]">Host Controls</h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Start Quiz */}
                  <button
                    type="button"
                    disabled={actionBusy || phase !== 'lobby' || playerCount === 0}
                    onClick={() => emitAdminAction('admin:start')}
                    className="min-h-[52px] bg-[#0B7C68] hover:bg-[#096655] disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-semibold rounded-xl px-5 py-3 transition-colors shadow-sm cursor-pointer"
                  >
                    Start Quiz
                  </button>

                  {/* Next Question */}
                  <button
                    type="button"
                    disabled={actionBusy || phase !== 'result'}
                    onClick={() => emitAdminAction('admin:next')}
                    className="min-h-[52px] bg-[#26BA9A] hover:bg-[#1fa487] disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-semibold rounded-xl px-5 py-3 transition-colors shadow-sm cursor-pointer"
                  >
                    {sessionState?.result?.isLast
                      ? 'Finish & Save Leaderboard'
                      : 'Next Question'}
                  </button>

                  {/* Skip Category Transition */}
                  <button
                    type="button"
                    disabled={actionBusy || phase !== 'category_transition'}
                    onClick={() => emitAdminAction('admin:skipTransition')}
                    className="min-h-[52px] border-2 border-[#0B7C68] text-[#0B7C68] hover:bg-[#E3F3ED] disabled:border-slate-200 disabled:text-slate-400 disabled:bg-transparent disabled:cursor-not-allowed font-semibold rounded-xl px-5 py-3 transition-colors cursor-pointer"
                  >
                    Skip Category Transition
                  </button>

                  {/* End Quiz (with confirmation) */}
                  <button
                    type="button"
                    disabled={actionBusy || phase === 'finished' || phase === 'idle'}
                    onClick={() => setShowEndConfirm(true)}
                    className="min-h-[52px] bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-semibold rounded-xl px-5 py-3 transition-colors shadow-sm cursor-pointer"
                  >
                    End Quiz
                  </button>
                </div>

                {phase === 'question' && (
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-4">
                    <span className="text-xs text-[#3F534D]">
                      Question timer running ({Math.max(0, timer.secondsDisplay)}s left).
                    </span>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => emitAdminAction('admin:endQuestion')}
                      className="text-xs font-semibold text-[#0B7C68] hover:underline cursor-pointer"
                    >
                      End Question Early
                    </button>
                  </div>
                )}
              </div>

              {/* Live Stage Card */}
              <div className="bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-6 space-y-4">
                <h2 className="text-lg font-bold text-[#0E201A]">Live Stage</h2>

                {phase === 'lobby' && (
                  <p className="text-sm text-[#3F534D]">
                    Waiting for players to join. Click <strong>Start Quiz</strong> once participants are ready.
                  </p>
                )}

                {phase === 'countdown' && (
                  <div className="p-4 bg-[#E3F3ED] rounded-xl text-[#0B7C68] font-semibold text-sm">
                    Initial countdown in progress ({Math.max(0, timer.secondsDisplay)}s)...
                  </div>
                )}

                {phase === 'category_transition' && (
                  <div className="p-5 bg-[#E3F3ED] rounded-xl space-y-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#0B7C68]">
                      Category {currentCategory?.position} of {currentCategory?.totalCategories} · Starting in {Math.max(0, timer.secondsDisplay)}s
                    </div>
                    <div className="text-base font-bold text-[#0E201A]">
                      {currentCategory?.title}
                    </div>
                  </div>
                )}

                {(phase === 'question' || phase === 'result') && currentQuestionObj && (
                  <div className="space-y-3">
                    {currentCategory && (
                      <div className="text-xs font-semibold text-[#0B7C68] bg-[#E3F3ED] inline-block px-3 py-1 rounded-full">
                        Category {currentCategory.position}/{currentCategory.totalCategories}: {currentCategory.title}
                      </div>
                    )}
                    <div className="text-base font-bold text-[#0E201A]">
                      Q{currentQuestionNum}. {currentQuestionObj.text}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(currentQuestionObj.options || []).map((opt, idx) => {
                        const letter = ['A', 'B', 'C', 'D'][idx] || idx + 1;
                        const isCorrect =
                          phase === 'result' &&
                          [].concat(currentQuestionObj.correctAnswer).map(Number).includes(Number(opt.id));
                        return (
                          <div
                            key={opt.id}
                            className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between ${
                              isCorrect
                                ? 'bg-[#E2F3ED] border-[#0B7C68] text-[#0B7C68] font-bold'
                                : 'bg-[#F8FAF9] border-slate-200 text-[#3F534D]'
                            }`}
                          >
                            <span>
                              <strong>{letter}.</strong> {opt.label}
                            </span>
                            {phase === 'result' && (
                              <span>{currentQuestionObj.counts?.[opt.id] ?? 0}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {phase === 'finished' && (
                  <div className="space-y-4">
                    <div className="p-4 bg-[#E3F3ED] rounded-xl text-[#0B7C68] font-semibold text-sm">
                      Quiz finished! Final leaderboard persisted to MySQL.
                    </div>

                    {leaderboard.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 text-xs uppercase text-[#7B968F]">
                              <th className="py-2 pr-3">Rank</th>
                              <th className="py-2 pr-3">Participant</th>
                              <th className="py-2 pr-3">ID</th>
                              <th className="py-2 pr-3">Points</th>
                              <th className="py-2">Time</th>
                            </tr>
                          </thead>
                          <tbody>
                            {leaderboard.map((row) => (
                              <tr key={row.participant_id} className="border-b border-slate-100">
                                <td className="py-2 pr-3 font-bold text-[#0B7C68]">#{row.rank}</td>
                                <td className="py-2 pr-3 font-medium text-[#0E201A]">{row.name}</td>
                                <td className="py-2 pr-3 text-[#3F534D]">{row.participant_id}</td>
                                <td className="py-2 pr-3 font-bold text-[#0F9579]">{row.total_points}</td>
                                <td className="py-2 text-[#3F534D]">{(row.total_time_ms / 1000).toFixed(2)}s</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-xs text-[#7B968F]">No leaderboard entries recorded.</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-10 text-center space-y-3">
            <h2 className="text-xl font-bold text-[#0E201A]">No Active Quiz Session</h2>
            <p className="text-sm text-[#3F534D] max-w-md mx-auto">
              Select a quiz above and click <strong>Create Session</strong> to generate a join code and QR code for participants.
            </p>
          </div>
        )}
      </main>

      {/* End Quiz Confirmation Modal */}
      {showEndConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-[20px] p-6 max-w-sm w-full shadow-2xl space-y-4">
            <h3 className="text-xl font-bold text-[#0E201A]">End Quiz Early?</h3>
            <p className="text-sm text-[#3F534D]">
              This will immediately finish session <strong>{sessionCode}</strong> for all participants and persist the final leaderboard.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowEndConfirm(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-[#3F534D] hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowEndConfirm(false);
                  emitAdminAction('admin:endQuiz');
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
              >
                Confirm End Quiz
              </button>
            </div>
          </div>
        </div>
      )}

      <PolyDecoration />
    </div>
  );
}
