import { pool } from '../db.js';
import {
  bindAdminSocket,
  handleAdminSocketDisconnect,
} from '../services/adminAuth.js';
import { verifyParticipantFromCookie } from '../services/participantAuth.js';

// participantId -> Map<socketId, lastActiveAtMs>
const onlineParticipants = new Map();

function getInactivityMs() {
  return Number(process.env.PRESENCE_INACTIVITY_SECONDS || 60) * 1000;
}

export function getOnlineParticipantIds() {
  const now = Date.now();
  const threshold = getInactivityMs();
  const active = [];

  for (const [pid, sockMap] of onlineParticipants.entries()) {
    for (const [sid, lastActive] of sockMap.entries()) {
      if (now - lastActive > threshold) {
        sockMap.delete(sid);
      }
    }
    if (sockMap.size === 0) {
      onlineParticipants.delete(pid);
    } else {
      active.push(pid);
    }
  }
  return active;
}

export function emitHostPresence(io) {
  if (!io) return;
  io.to('admin').emit('host:presence_update', {
    onlineParticipantIds: getOnlineParticipantIds(),
  });
}

export function emitHostDataRefresh(io) {
  if (!io) return;
  io.to('admin').emit('host:data_refresh', {
    onlineParticipantIds: getOnlineParticipantIds(),
  });
}

export function disconnectParticipantSockets(io, participantId) {
  if (!io) return;
  const sockMap = onlineParticipants.get(participantId);
  if (sockMap) {
    for (const sid of sockMap.keys()) {
      const sock = io.sockets.sockets.get(sid);
      if (sock) {
        sock.data = {};
        sock.disconnect(true);
      }
    }
    onlineParticipants.delete(participantId);
  }
  emitHostPresence(io);
}

export function startPresenceSweeper(io, intervalMs = 10000) {
  return setInterval(() => {
    const before = onlineParticipants.size;
    const active = getOnlineParticipantIds();
    if (active.length !== before) {
      emitHostPresence(io);
    }
  }, intervalMs);
}

const handle = (fn) => async (...args) => {
  const ack = typeof args.at(-1) === 'function' ? args.pop() : null;
  try {
    ack?.({ ok: true, ...(await fn(...args)) });
  } catch (e) {
    ack?.({ ok: false, error: e.message });
  }
};

export function registerSockets(io) {
  io.on('connection', (socket) => {
    socket.on('participant:online', handle(async () => {
      const participant = await verifyParticipantFromCookie(socket.handshake.headers.cookie);
      if (!participant) {
        throw new Error('Unauthorized: participant login required');
      }

      socket.data = { role: 'participant', participantId: participant.id };
      socket.join(`participant:${participant.id}`);

      if (!onlineParticipants.has(participant.id)) {
        onlineParticipants.set(participant.id, new Map());
      }
      onlineParticipants.get(participant.id).set(socket.id, Date.now());

      await pool.query('UPDATE participants SET last_seen_at = NOW() WHERE id = ?', [
        participant.id,
      ]);

      emitHostPresence(io);
      return { participantId: participant.id };
    }));

    socket.on('participant:heartbeat', handle(async () => {
      const pid = socket.data?.role === 'participant' ? socket.data.participantId : null;
      if (!pid) {
        const participant = await verifyParticipantFromCookie(socket.handshake.headers.cookie);
        if (!participant) throw new Error('Unauthorized');
        socket.data = { role: 'participant', participantId: participant.id };
      }
      const activePid = socket.data.participantId;
      if (!onlineParticipants.has(activePid)) {
        onlineParticipants.set(activePid, new Map());
      }
      onlineParticipants.get(activePid).set(socket.id, Date.now());
      await pool.query('UPDATE participants SET last_seen_at = NOW() WHERE id = ?', [activePid]);
      return { ok: true };
    }));

    socket.on('admin:subscribe', handle(async () => {
      const session = bindAdminSocket(
        socket.handshake.headers.cookie,
        socket.id,
        io
      );
      socket.data = {
        role: 'admin',
        adminSessionId: session.sessionId,
      };
      socket.join('admin');
      return { onlineParticipantIds: getOnlineParticipantIds() };
    }));

    socket.on('disconnect', () => {
      if (socket.data?.role === 'admin') {
        handleAdminSocketDisconnect(socket.id);
      } else if (socket.data?.role === 'participant') {
        const pid = socket.data.participantId;
        const sockMap = onlineParticipants.get(pid);
        if (sockMap) {
          sockMap.delete(socket.id);
          if (sockMap.size === 0) {
            onlineParticipants.delete(pid);
          }
          emitHostPresence(io);
        }
      }
    });
  });
}
