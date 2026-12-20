import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { socket } from '../socket';
import Navbar from '../components/Navbar';
import PolyDecoration from '../components/PolyDecoration';

export default function ParticipantDashboard() {
  const SERVER_URL = import.meta.env.VITE_SERVER_URL ||
    (import.meta.env.PROD ? window.location.origin : 'http://localhost:4000');
  const navigate = useNavigate();

  const [participant, setParticipant] = useState(null);
  const [articles, setArticles] = useState([]);
  const [totalCount, setTotalCount] = useState(8);
  const [completedCount, setCompletedCount] = useState(0);
  const [inProgressCount, setInProgressCount] = useState(0);
  const [remainingCount, setRemainingCount] = useState(8);
  const [selectedQuizId, setSelectedQuizId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    try {
      const [meRes, artRes] = await Promise.all([
        fetch(`${SERVER_URL}/api/participant/me`, { credentials: 'include' }),
        fetch(`${SERVER_URL}/api/articles`, { credentials: 'include' }),
      ]);

      if (meRes.status === 401 || artRes.status === 401) {
        navigate('/', { replace: true });
        return;
      }

      const meData = await meRes.json();
      const artData = await artRes.json();

      setParticipant(meData.participant);
      setArticles(artData.articles || []);
      setTotalCount(artData.totalCount ?? (artData.articles?.length || 8));
      setCompletedCount(artData.completedCount ?? 0);
      setInProgressCount(artData.inProgressCount ?? 0);
      setRemainingCount(artData.remainingCount ?? 0);
      setLoading(false);
    } catch {
      setError('Failed to load your dashboard. Please refresh.');
      setLoading(false);
    }
  }, [SERVER_URL, navigate]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Online presence & heartbeat tracking via Socket.io
  useEffect(() => {
    if (!participant) return;

    const emitOnline = () => {
      socket.emit('participant:online', () => { });
    };

    socket.on('connect', emitOnline);
    if (socket.connected) {
      emitOnline();
    } else {
      socket.connect();
    }

    const heartbeatTimer = setInterval(() => {
      if (socket.connected) {
        socket.emit('participant:heartbeat', () => { });
      }
    }, 20000);

    return () => {
      clearInterval(heartbeatTimer);
      socket.off('connect', emitOnline);
    };
  }, [participant]);

  const handleLogout = async () => {
    try {
      await fetch(`${SERVER_URL}/api/participant/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      if (socket.connected) socket.disconnect();
      navigate('/', { replace: true });
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] flex flex-col relative overflow-hidden">
        <Navbar />
        <main className="flex-1 flex items-center justify-center p-6 relative z-10">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-3 border-[#0B7C68] border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-[#3F534D] font-medium">Loading your article library...</p>
          </div>
        </main>
        <PolyDecoration />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col relative overflow-hidden">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-10 relative z-10 space-y-8">
        {/* Profile & Progress Overview */}
        <div className="bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <span className="inline-block bg-[#E3F3ED] text-[#0B7C68] text-xs font-semibold px-3 py-1 rounded-full">
              Emanate Technical Library
            </span>
            <h1 className="text-2xl sm:text-3xl font-light text-[#0E201A]">
              Welcome, <span className="font-bold wavy-underline">{participant?.name}</span>
            </h1>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs sm:text-sm text-[#3F534D] pt-1">
              <span>
                <strong className="text-[#0E201A]">Roll No:</strong> {participant?.rollNumber}
              </span>
              <span>
                <strong className="text-[#0E201A]">Email:</strong> {participant?.email}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="bg-[#F8FAF9] border border-slate-200/70 rounded-2xl px-4 py-3 text-center min-w-[88px]">
              <div className="text-2xl font-bold text-[#0E201A]">{totalCount}</div>
              <div className="text-[11px] font-medium text-[#3F534D]">Total</div>
            </div>
            <div className="bg-[#F8FAF9] border border-slate-200/70 rounded-2xl px-4 py-3 text-center min-w-[88px]">
              <div className="text-2xl font-bold text-[#0F9579]">{completedCount}</div>
              <div className="text-[11px] font-medium text-[#3F534D]">Completed</div>
            </div>
            <div className="bg-[#F8FAF9] border border-slate-200/70 rounded-2xl px-4 py-3 text-center min-w-[88px]">
              <div className="text-2xl font-bold text-amber-600">{inProgressCount}</div>
              <div className="text-[11px] font-medium text-[#3F534D]">In Progress</div>
            </div>
            <div className="bg-[#F8FAF9] border border-slate-200/70 rounded-2xl px-4 py-3 text-center min-w-[88px]">
              <div className="text-2xl font-bold text-[#0E201A]">{remainingCount}</div>
              <div className="text-[11px] font-medium text-[#3F534D]">Remaining</div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="border border-slate-300 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 text-[#3F534D] font-semibold text-sm px-4 py-3 rounded-xl transition-colors cursor-pointer"
            >
              Logout
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium rounded-2xl p-4">
            {error}
          </div>
        )}

        {/* Section Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#0E201A]">
              Choose an Article Quiz
            </h2>
            <p className="text-sm text-[#3F534D]">
              Select any article in any order. Each quiz has 10 questions (5 minutes).
            </p>
          </div>
        </div>

        {/* 8 Article Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {articles.map((art) => {
            const numLabel = String(art.articleNumber).padStart(2, '0');
            const isCompleted = art.status === 'completed';
            const isInProgress = art.status === 'in_progress';
            const isSelected = selectedQuizId === art.quizId;

            return (
              <article
                key={art.quizId}
                onClick={() => setSelectedQuizId(art.quizId)}
                className={`group bg-white rounded-[20px] overflow-hidden border transition-all duration-300 flex flex-col justify-between shadow-[0_10px_28px_rgba(0,0,0,0.05)] hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(11,124,104,0.12)] ${isSelected
                    ? 'border-[#26BA9A] ring-2 ring-[#26BA9A]/30'
                    : 'border-slate-100/90'
                  }`}
              >
                <div>
                  {/* Topic-Specific Image */}
                  <div className="relative h-40 w-full overflow-hidden bg-[#E7F0ED]">
                    <img
                      src={art.imagePath || '/images/articles/chemistry-of-space.svg'}
                      alt={art.title}
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    />
                    <div className="absolute top-3 left-3">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-white bg-[#0E201A]/80 backdrop-blur-xs px-2.5 py-1 rounded-full">
                        Article {numLabel}
                      </span>
                    </div>
                    <div className="absolute top-3 right-3">
                      {isCompleted ? (
                        <span className="text-[11px] font-semibold text-[#0B7C68] bg-[#E2F3ED] border border-[#32907E]/30 px-2.5 py-1 rounded-full shadow-xs">
                          Completed
                        </span>
                      ) : isInProgress ? (
                        <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-full shadow-xs">
                          In Progress
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-[#0E201A] bg-white/90 backdrop-blur-xs px-2.5 py-1 rounded-full shadow-xs">
                          Available
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-5 space-y-2.5">
                    <h3 className="text-base font-bold text-[#0E201A] leading-snug line-clamp-2">
                      {art.title}
                    </h3>
                    {art.description && (
                      <p className="text-xs text-[#3F534D] leading-relaxed line-clamp-3">
                        {art.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Card Footer */}
                <div className="px-5 pb-5 pt-2 space-y-3">
                  <div className="flex items-center justify-between text-xs text-[#7B968F] font-medium border-t border-slate-100 pt-3">
                    <span>{art.totalQuestions} questions</span>
                    <span>5 minutes</span>
                  </div>

                  {isCompleted ? (
                    <button
                      type="button"
                      disabled
                      className="w-full min-h-[46px] bg-[#EEF4F2] text-[#7B968F] font-semibold text-sm rounded-xl py-2.5 cursor-not-allowed"
                    >
                      Completed
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedQuizId(art.quizId);
                        navigate(`/quiz/${art.quizId}`);
                      }}
                      className={`w-full min-h-[46px] font-semibold text-sm rounded-xl py-2.5 transition-colors shadow-sm cursor-pointer ${isInProgress
                          ? 'bg-[#26BA9A] hover:bg-[#1fa487] text-white'
                          : 'bg-[#0B7C68] hover:bg-[#096655] text-white'
                        }`}
                    >
                      {isInProgress ? 'Resume Quiz' : 'Start Quiz'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </main>

      <PolyDecoration />
    </div>
  );
}
