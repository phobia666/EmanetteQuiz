import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { socket } from '../socket';
import Navbar from '../components/Navbar';
import PolyDecoration from '../components/PolyDecoration';

export default function AdminDashboard() {
  const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:4000';
  const navigate = useNavigate();

  const [authChecked, setAuthChecked] = useState(false);
  const [activeTab, setActiveTab] = useState('leaderboards'); // 'leaderboards' | 'participants'

  const [leaderboards, setLeaderboards] = useState([]);
  const [selectedQuizId, setSelectedQuizId] = useState(null);

  const [participants, setParticipants] = useState([]);
  const [stats, setStats] = useState({
    totalCompletedAttempts: 0,
    totalInProgressAttempts: 0,
    totalRemainingAttempts: 0,
  });
  const [onlineIds, setOnlineIds] = useState(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('createdAt'); // name | rollNumber | createdAt | online | completedCount | remainingCount
  const [sortDir, setSortDir] = useState('desc'); // asc | desc

  const [inspectTarget, setInspectTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const redirectToLogin = useCallback(() => {
    navigate('/login', { replace: true });
  }, [navigate]);

  const fetchHostData = useCallback(async () => {
    try {
      const [lbRes, partRes] = await Promise.all([
        fetch(`${SERVER_URL}/api/admin/leaderboards`, { credentials: 'include' }),
        fetch(`${SERVER_URL}/api/admin/participants`, { credentials: 'include' }),
      ]);

      if (lbRes.status === 401 || partRes.status === 401) {
        redirectToLogin();
        return;
      }

      const lbData = await lbRes.json();
      const partData = await partRes.json();

      const lbs = lbData.leaderboards || [];
      setLeaderboards(lbs);
      setSelectedQuizId((prev) => prev ?? (lbs[0]?.quizId || null));

      const pList = partData.participants || [];
      setParticipants(pList);
      setStats({
        totalCompletedAttempts: partData.totalCompletedAttempts ?? 0,
        totalInProgressAttempts: partData.totalInProgressAttempts ?? 0,
        totalRemainingAttempts: partData.totalRemainingAttempts ?? 0,
      });
      setOnlineIds(new Set(pList.filter((p) => p.online).map((p) => p.id)));
      setInspectTarget((prev) =>
        prev ? pList.find((p) => p.id === prev.id) || null : null
      );
      setAuthChecked(true);
    } catch {
      setError('Failed to fetch host dashboard data.');
    }
  }, [SERVER_URL, redirectToLogin]);

  // Verify admin session on load
  useEffect(() => {
    let ignore = false;
    fetch(`${SERVER_URL}/api/admin/me`, { credentials: 'include' })
      .then((res) => {
        if (!res.ok) throw new Error('Unauthorized');
        return res.json();
      })
      .then(() => {
        if (!ignore) fetchHostData();
      })
      .catch(() => {
        if (!ignore) redirectToLogin();
      });
    return () => {
      ignore = true;
    };
  }, [SERVER_URL, fetchHostData, redirectToLogin]);

  // Live presence & data refresh via Socket.io
  useEffect(() => {
    if (!authChecked) return;

    const subscribeAdmin = () => {
      socket.emit('admin:subscribe', (res) => {
        if (res?.ok) {
          setOnlineIds(new Set(res.onlineParticipantIds || []));
        } else if (res?.error) {
          setError(res.error);
          if (
            res.error.toLowerCase().includes('unauthorized') ||
            res.error.toLowerCase().includes('expired')
          ) {
            redirectToLogin();
          }
        }
      });
    };

    const onPresenceUpdate = ({ onlineParticipantIds }) => {
      setOnlineIds(new Set(onlineParticipantIds || []));
    };

    const onDataRefresh = ({ onlineParticipantIds }) => {
      if (onlineParticipantIds) {
        setOnlineIds(new Set(onlineParticipantIds));
      }
      fetchHostData();
    };

    socket.on('connect', subscribeAdmin);
    socket.on('host:presence_update', onPresenceUpdate);
    socket.on('host:data_refresh', onDataRefresh);

    if (socket.connected) socket.disconnect();
    socket.connect();

    return () => {
      socket.off('connect', subscribeAdmin);
      socket.off('host:presence_update', onPresenceUpdate);
      socket.off('host:data_refresh', onDataRefresh);
    };
  }, [authChecked, fetchHostData, redirectToLogin]);

  const handleDeleteParticipant = async (participant) => {
    if (!participant || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(
        `${SERVER_URL}/api/admin/participants/${participant.id}`,
        {
          method: 'DELETE',
          credentials: 'include',
        }
      );
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        const d = await res.json();
        setError(d?.error || 'Failed to delete participant.');
      } else {
        setDeleteTarget(null);
        setInspectTarget(null);
        await fetchHostData();
      }
    } catch {
      setError('Network error while deleting participant.');
    } finally {
      setBusy(false);
    }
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

  const toggleSort = (col) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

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

  const onlineCount = participants.filter((p) => onlineIds.has(p.id)).length;
  const selectedLeaderboard =
    leaderboards.find((lb) => lb.quizId === selectedQuizId) || leaderboards[0];

  const filteredAndSortedParticipants = participants
    .filter((p) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.rollNumber.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortBy === 'online') {
        const ao = onlineIds.has(a.id) ? 1 : 0;
        const bo = onlineIds.has(b.id) ? 1 : 0;
        return (ao - bo) * dir;
      }
      if (sortBy === 'completedCount' || sortBy === 'remainingCount') {
        return (a[sortBy] - b[sortBy]) * dir;
      }
      if (sortBy === 'createdAt') {
        return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dir;
      }
      return String(a[sortBy]).localeCompare(String(b[sortBy])) * dir;
    });

  const formatDateTime = (dt) => {
    if (!dt) return '—';
    return new Date(dt).toLocaleString();
  };

  const sortArrow = (col) =>
    sortBy === col ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';

  return (
    <div className="min-h-[100dvh] flex flex-col relative overflow-hidden">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-10 relative z-10 space-y-6">
        {/* Top Bar */}
        <div className="bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="inline-block bg-[#E3F3ED] text-[#0B7C68] text-xs font-semibold px-3 py-1 rounded-full mb-2">
              Private Host Control Center
            </span>
            <h1 className="text-2xl sm:text-3xl font-light text-[#0E201A]">
              Administrator <span className="font-bold wavy-underline">Dashboard</span>
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={fetchHostData}
              className="bg-[#E3F3ED] hover:bg-[#d2ece3] text-[#0B7C68] font-semibold text-sm px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
            >
              Refresh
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

        {/* Overview Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white rounded-[20px] p-5 shadow-sm border border-slate-100">
            <div className="text-xs font-semibold text-[#7B968F] uppercase tracking-wider mb-1">
              Total Registered
            </div>
            <div className="text-3xl font-bold text-[#0F9579]">
              {participants.length}
            </div>
          </div>

          <div className="bg-white rounded-[20px] p-5 shadow-sm border border-slate-100">
            <div className="text-xs font-semibold text-[#7B968F] uppercase tracking-wider mb-1">
              Currently Online
            </div>
            <div className="text-3xl font-bold text-[#0B7C68] flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#26BA9A] animate-pulse" />
              {onlineCount}
            </div>
          </div>

          <div className="bg-white rounded-[20px] p-5 shadow-sm border border-slate-100">
            <div className="text-xs font-semibold text-[#7B968F] uppercase tracking-wider mb-1">
              Completed Attempts
            </div>
            <div className="text-3xl font-bold text-[#0F9579]">
              {stats.totalCompletedAttempts}
            </div>
          </div>

          <div className="bg-white rounded-[20px] p-5 shadow-sm border border-slate-100">
            <div className="text-xs font-semibold text-[#7B968F] uppercase tracking-wider mb-1">
              Remaining / In-Progress
            </div>
            <div className="text-3xl font-bold text-[#0E201A]">
              {stats.totalRemainingAttempts}
              <span className="text-xs font-medium text-amber-700 ml-2">
                ({stats.totalInProgressAttempts} active)
              </span>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('leaderboards')}
            className={`px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors cursor-pointer ${
              activeTab === 'leaderboards'
                ? 'bg-[#0B7C68] text-white shadow-sm'
                : 'bg-white text-[#3F534D] border border-slate-200 hover:border-[#0B7C68]'
            }`}
          >
            8 Article Leaderboards
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('participants')}
            className={`px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors cursor-pointer ${
              activeTab === 'participants'
                ? 'bg-[#0B7C68] text-white shadow-sm'
                : 'bg-white text-[#3F534D] border border-slate-200 hover:border-[#0B7C68]'
            }`}
          >
            Participant Management ({participants.length})
          </button>
        </div>

        {/* TAB 1: 8 Separate Article Leaderboards */}
        {activeTab === 'leaderboards' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {leaderboards.map((lb) => {
                const isSelected = lb.quizId === selectedLeaderboard?.quizId;
                return (
                  <button
                    key={lb.quizId}
                    type="button"
                    onClick={() => setSelectedQuizId(lb.quizId)}
                    className={`p-3 rounded-xl text-left border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#0B7C68] text-white border-[#0B7C68] shadow-sm'
                        : 'bg-white text-[#0E201A] border-slate-200 hover:border-[#26BA9A]'
                    }`}
                  >
                    <div className="text-[11px] font-bold uppercase opacity-80">
                      Article {String(lb.articleNumber).padStart(2, '0')}
                    </div>
                    <div className="text-xs font-semibold truncate mt-0.5">
                      {lb.title}
                    </div>
                    <div className="text-[11px] opacity-80 mt-1">
                      {lb.entries.length} completed
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedLeaderboard && (
              <div className="bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-[#0B7C68]">
                      Article {String(selectedLeaderboard.articleNumber).padStart(2, '0')} Leaderboard
                    </span>
                    <h2 className="text-lg sm:text-xl font-bold text-[#0E201A]">
                      {selectedLeaderboard.title}
                    </h2>
                  </div>
                  <span className="text-xs font-semibold bg-[#E3F3ED] text-[#0B7C68] px-3 py-1 rounded-full self-start sm:self-center">
                    Max {selectedLeaderboard.maxPoints} pts
                  </span>
                </div>

                {selectedLeaderboard.entries.length === 0 ? (
                  <p className="text-sm text-[#7B968F] py-6 text-center">
                    No participants have completed this article yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs uppercase text-[#7B968F]">
                          <th className="py-2.5 pr-4">Rank</th>
                          <th className="py-2.5 pr-4">Participant Name</th>
                          <th className="py-2.5 pr-4">Roll Number</th>
                          <th className="py-2.5 pr-4">Points Obtained</th>
                          <th className="py-2.5 pr-4">Response Time</th>
                          <th className="py-2.5">Completion Time</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedLeaderboard.entries.map((entry) => (
                          <tr key={entry.attemptId} className="border-b border-slate-100">
                            <td className="py-3 pr-4 font-bold text-[#0B7C68]">
                              #{entry.rank}
                            </td>
                            <td className="py-3 pr-4 font-semibold text-[#0E201A]">
                              {entry.name}
                            </td>
                            <td className="py-3 pr-4 text-[#3F534D]">
                              {entry.rollNumber}
                            </td>
                            <td className="py-3 pr-4 font-bold text-[#0F9579]">
                              {entry.totalPoints} / {selectedLeaderboard.maxPoints}
                            </td>
                            <td className="py-3 pr-4 text-[#3F534D]">
                              {(entry.totalTimeMs / 1000).toFixed(2)}s
                            </td>
                            <td className="py-3 text-[#3F534D]">
                              {formatDateTime(entry.completedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Participant Management (No scores in general list) */}
        {activeTab === 'participants' && (
          <div className="bg-white rounded-[20px] shadow-[0_15px_35px_rgba(0,0,0,0.06)] border border-slate-100/80 p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-[#0E201A]">
                Registered Participants
              </h2>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, roll no., or email..."
                className="border border-[#7B968F] focus:border-[#26BA9A] rounded-xl px-4 py-2 text-sm text-[#0E201A] outline-none w-full sm:w-72"
              />
            </div>

            {filteredAndSortedParticipants.length === 0 ? (
              <p className="text-sm text-[#7B968F] py-6 text-center">
                No matching participants found.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-[#7B968F]">
                      <th
                        onClick={() => toggleSort('online')}
                        className="py-2.5 pr-4 cursor-pointer hover:text-[#0E201A]"
                      >
                        Status{sortArrow('online')}
                      </th>
                      <th
                        onClick={() => toggleSort('name')}
                        className="py-2.5 pr-4 cursor-pointer hover:text-[#0E201A]"
                      >
                        Full Name{sortArrow('name')}
                      </th>
                      <th
                        onClick={() => toggleSort('rollNumber')}
                        className="py-2.5 pr-4 cursor-pointer hover:text-[#0E201A]"
                      >
                        Roll Number{sortArrow('rollNumber')}
                      </th>
                      <th className="py-2.5 pr-4">Email</th>
                      <th
                        onClick={() => toggleSort('createdAt')}
                        className="py-2.5 pr-4 cursor-pointer hover:text-[#0E201A]"
                      >
                        Registered{sortArrow('createdAt')}
                      </th>
                      <th
                        onClick={() => toggleSort('completedCount')}
                        className="py-2.5 pr-4 cursor-pointer hover:text-[#0E201A]"
                      >
                        Completed{sortArrow('completedCount')}
                      </th>
                      <th
                        onClick={() => toggleSort('remainingCount')}
                        className="py-2.5 pr-4 cursor-pointer hover:text-[#0E201A]"
                      >
                        Remaining{sortArrow('remainingCount')}
                      </th>
                      <th className="py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAndSortedParticipants.map((p) => {
                      const isOnline = onlineIds.has(p.id);
                      return (
                        <tr key={p.id} className="border-b border-slate-100">
                          <td className="py-3 pr-4 whitespace-nowrap">
                            {isOnline ? (
                              <span className="inline-flex items-center gap-1.5 bg-[#E2F3ED] text-[#0B7C68] text-xs font-semibold px-2.5 py-1 rounded-full">
                                <span className="w-2 h-2 rounded-full bg-[#26BA9A]" />
                                Online
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 bg-slate-100 text-[#7B968F] text-xs font-semibold px-2.5 py-1 rounded-full">
                                Offline
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-4 font-semibold text-[#0E201A] whitespace-nowrap">
                            {p.name}
                          </td>
                          <td className="py-3 pr-4 text-[#3F534D] whitespace-nowrap">
                            {p.rollNumber}
                          </td>
                          <td className="py-3 pr-4 text-[#3F534D] whitespace-nowrap">
                            {p.email}
                          </td>
                          <td className="py-3 pr-4 text-xs text-[#3F534D] whitespace-nowrap">
                            {formatDateTime(p.createdAt)}
                          </td>
                          <td className="py-3 pr-4 font-bold text-[#0F9579]">
                            {p.completedCount}
                          </td>
                          <td className="py-3 pr-4 font-medium text-[#3F534D]">
                            {p.remainingCount}
                          </td>
                          <td className="py-3 text-right whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              onClick={() => setInspectTarget(p)}
                              className="text-xs font-semibold text-[#0B7C68] hover:bg-[#E3F3ED] px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                            >
                              Inspect
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              className="text-xs font-semibold text-rose-600 hover:text-rose-800 hover:bg-rose-50 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                            >
                              Delete User
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Inspect Participant Detail Modal */}
      {inspectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-[20px] p-6 sm:p-8 max-w-2xl w-full shadow-2xl space-y-5 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#0B7C68]">
                  Participant Details
                </span>
                <h3 className="text-2xl font-bold text-[#0E201A]">
                  {inspectTarget.name}
                </h3>
                <p className="text-xs sm:text-sm text-[#3F534D] mt-1">
                  Roll No: <strong>{inspectTarget.rollNumber}</strong> · Email:{' '}
                  <strong>{inspectTarget.email}</strong>
                </p>
                <p className="text-xs text-[#7B968F] mt-0.5">
                  Registered: {formatDateTime(inspectTarget.createdAt)} · Last Active:{' '}
                  {formatDateTime(inspectTarget.lastSeenAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="text-sm font-semibold text-[#3F534D] hover:text-[#0E201A] px-3 py-1 rounded-lg border border-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-2.5">
              {inspectTarget.articleStatuses.map((as) => (
                <div
                  key={as.quizId}
                  className="p-3.5 rounded-xl bg-[#F8FAF9] border border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#0B7C68] uppercase">
                      Article {String(as.articleNumber).padStart(2, '0')}
                    </div>
                    <div className="text-sm font-semibold text-[#0E201A]">
                      {as.title}
                    </div>
                    <div className="text-[11px] text-[#7B968F] mt-0.5">
                      Started: {formatDateTime(as.startedAt)} · Completed:{' '}
                      {formatDateTime(as.completedAt)}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold px-3 py-1 rounded-full self-start sm:self-center shrink-0 ${
                      as.status === 'completed'
                        ? 'bg-[#E2F3ED] text-[#0B7C68]'
                        : as.status === 'in_progress'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {as.status === 'completed'
                      ? 'Completed'
                      : as.status === 'in_progress'
                      ? 'In Progress'
                      : 'Available'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Delete Participant Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-[20px] p-6 max-w-sm w-full shadow-2xl space-y-4">
            <h3 className="text-xl font-bold text-[#0E201A]">Delete User?</h3>
            <p className="text-sm text-[#3F534D]">
              This will permanently remove <strong>{deleteTarget.name}</strong> ({deleteTarget.rollNumber}), revoke their session, and delete all of their attempts and leaderboard entries.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-[#3F534D] hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDeleteParticipant(deleteTarget)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {busy ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <PolyDecoration />
    </div>
  );
}
