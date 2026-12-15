import crypto from 'crypto';

export const ADMIN_COOKIE_NAME = 'lq_admin_session';

// Fallback CSPRNG secret if ADMIN_TOKEN_SECRET is not set
const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSecret() {
  return process.env.ADMIN_TOKEN_SECRET || FALLBACK_SECRET;
}

function getTtlMs() {
  return Number(process.env.ADMIN_SESSION_TTL_SECONDS || 7200) * 1000;
}

function getGraceMs() {
  return Number(process.env.ADMIN_GRACE_SECONDS || 60) * 1000;
}

// Exclusive server-side administrator lock
// { sessionId, expiresAt, socketId, disconnectedAt, graceTimer }
let activeAdmin = null;

function clearLock() {
  if (activeAdmin?.graceTimer) {
    clearTimeout(activeAdmin.graceTimer);
  }
  activeAdmin = null;
}

function safeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSecret())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSecret())
    .update(data)
    .digest('base64url');
  if (!safeEqualStr(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!payload?.sid || !payload?.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

export function isLockOccupied() {
  if (!activeAdmin) return false;
  if (Date.now() > activeAdmin.expiresAt) {
    clearLock();
    return false;
  }
  if (activeAdmin.socketId === null && activeAdmin.disconnectedAt !== null) {
    if (Date.now() - activeAdmin.disconnectedAt > getGraceMs()) {
      clearLock();
      return false;
    }
  }
  return true;
}

export function verifyAdminSessionFromCookie(cookieHeader) {
  const cookies = parseCookies(cookieHeader);
  const token = cookies[ADMIN_COOKIE_NAME];
  const payload = verifyToken(token);
  if (!payload) return null;

  if (!isLockOccupied()) return null;
  if (!activeAdmin || activeAdmin.sessionId !== payload.sid) return null;

  return {
    sessionId: activeAdmin.sessionId,
    expiresAt: activeAdmin.expiresAt,
  };
}

export function loginAdmin(password, existingCookieHeader) {
  const configuredPassword = process.env.ADMIN_PASSWORD;
  if (!configuredPassword) {
    throw new Error('Administrator password is not configured on the server');
  }

  if (!password || !safeEqualStr(password, configuredPassword)) {
    const err = new Error('Invalid password');
    err.status = 401;
    throw err;
  }

  // Allow same already-authenticated browser session to re-verify/refresh cleanly
  const existingSession = verifyAdminSessionFromCookie(existingCookieHeader);
  if (existingSession) {
    const expiresAt = Date.now() + getTtlMs();
    activeAdmin.expiresAt = expiresAt;
    const token = signToken({ sid: activeAdmin.sessionId, exp: expiresAt });
    return { token, expiresAt, sessionId: activeAdmin.sessionId };
  }

  // Reject if another administrator holds the active lock
  if (isLockOccupied()) {
    const err = new Error('Another administrator session is currently active');
    err.status = 409;
    throw err;
  }

  const sessionId = crypto.randomUUID();
  const expiresAt = Date.now() + getTtlMs();
  activeAdmin = {
    sessionId,
    expiresAt,
    socketId: null,
    disconnectedAt: null,
    graceTimer: null,
  };

  const token = signToken({ sid: sessionId, exp: expiresAt });
  return { token, expiresAt, sessionId };
}

export function logoutAdmin(cookieHeader, io) {
  const session = verifyAdminSessionFromCookie(cookieHeader);
  if (session && activeAdmin) {
    if (activeAdmin.socketId && io) {
      const sock = io.sockets.sockets.get(activeAdmin.socketId);
      if (sock) {
        sock.data = {};
        sock.disconnect(true);
      }
    }
    clearLock();
    return true;
  }
  return false;
}

export function bindAdminSocket(cookieHeader, socketId, io) {
  const session = verifyAdminSessionFromCookie(cookieHeader);
  if (!session || !activeAdmin) {
    throw new Error('Unauthorized: administrator login required');
  }

  // If another socket is currently connected under this admin session, reject
  if (activeAdmin.socketId && activeAdmin.socketId !== socketId) {
    const existingSock = io.sockets.sockets.get(activeAdmin.socketId);
    if (existingSock?.connected) {
      throw new Error('Another administrator socket is already connected');
    }
  }

  if (activeAdmin.graceTimer) {
    clearTimeout(activeAdmin.graceTimer);
    activeAdmin.graceTimer = null;
  }
  activeAdmin.socketId = socketId;
  activeAdmin.disconnectedAt = null;
  return session;
}

export function assertActiveAdminSocket(socket) {
  if (socket.data?.role !== 'admin' || !socket.data?.adminSessionId) {
    throw new Error('Unauthorized: administrator authentication required');
  }
  if (!isLockOccupied() || !activeAdmin) {
    throw new Error('Administrator session expired or logged out');
  }
  if (activeAdmin.sessionId !== socket.data.adminSessionId) {
    throw new Error('Administrator session is no longer active');
  }
  if (activeAdmin.socketId !== socket.id) {
    throw new Error('Another administrator socket holds control');
  }
  if (Date.now() > activeAdmin.expiresAt) {
    clearLock();
    throw new Error('Administrator session expired');
  }
}

export function handleAdminSocketDisconnect(socketId) {
  if (!activeAdmin || activeAdmin.socketId !== socketId) return;

  activeAdmin.socketId = null;
  activeAdmin.disconnectedAt = Date.now();
  const disconnectedSessionId = activeAdmin.sessionId;
  const graceMs = getGraceMs();

  if (activeAdmin.graceTimer) {
    clearTimeout(activeAdmin.graceTimer);
  }
  activeAdmin.graceTimer = setTimeout(() => {
    if (
      activeAdmin &&
      activeAdmin.sessionId === disconnectedSessionId &&
      activeAdmin.socketId === null
    ) {
      clearLock();
    }
  }, graceMs);
}

// Helper for tests to reset lock state cleanly
export function _resetAdminLockForTest() {
  clearLock();
}
