import crypto from 'crypto';
import { pool } from '../db.js';
import { parseCookies } from './adminAuth.js';

export const PARTICIPANT_COOKIE_NAME = 'lq_participant_session';

const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSecret() {
  return process.env.PARTICIPANT_TOKEN_SECRET || FALLBACK_SECRET;
}

function getTtlMs() {
  return Number(process.env.PARTICIPANT_SESSION_TTL_SECONDS || 43200) * 1000; // 12h default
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
    if (!payload?.pid || !payload?.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export async function registerOrLoginParticipant({ name, rollNumber, email }) {
  const trimmedName = String(name || '').trim().slice(0, 80);
  const normalizedRoll = String(rollNumber || '').trim().toUpperCase().slice(0, 60);
  const trimmedEmail = String(email || '').trim().toLowerCase().slice(0, 120);

  if (!trimmedName) {
    const err = new Error('Full name is required');
    err.status = 400;
    throw err;
  }
  if (!normalizedRoll || !/^[A-Z0-9]+$/.test(normalizedRoll)) {
    const err = new Error(
      'Roll number must contain only uppercase letters and numbers (no spaces or special characters).'
    );
    err.status = 400;
    throw err;
  }
  if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    const err = new Error('A valid email address is required');
    err.status = 400;
    throw err;
  }

  const [[existing]] = await pool.query(
    'SELECT id, name, roll_number, email FROM participants WHERE roll_number = ? LIMIT 1',
    [normalizedRoll]
  );

  let participant;
  if (existing) {
    if (existing.email.toLowerCase() !== trimmedEmail) {
      const err = new Error(
        'This roll number is already registered with a different email address.'
      );
      err.status = 409;
      throw err;
    }
    await pool.query(
      'UPDATE participants SET name = ?, last_seen_at = NOW() WHERE id = ?',
      [trimmedName, existing.id]
    );
    participant = {
      id: existing.id,
      name: trimmedName,
      rollNumber: existing.roll_number,
      email: existing.email,
    };
  } else {
    const id = crypto.randomUUID();
    await pool.query(
      'INSERT INTO participants (id, name, roll_number, email, last_seen_at) VALUES (?, ?, ?, ?, NOW())',
      [id, trimmedName, normalizedRoll, trimmedEmail]
    );
    participant = {
      id,
      name: trimmedName,
      rollNumber: normalizedRoll,
      email: trimmedEmail,
    };
  }

  const expiresAt = Date.now() + getTtlMs();
  const token = signToken({ pid: participant.id, exp: expiresAt });
  return { participant, token, expiresAt };
}

export async function verifyParticipantFromCookie(cookieHeader) {
  const cookies = parseCookies(cookieHeader);
  const token = cookies[PARTICIPANT_COOKIE_NAME];
  const payload = verifyToken(token);
  if (!payload) return null;

  const [[row]] = await pool.query(
    'SELECT id, name, roll_number, email FROM participants WHERE id = ? LIMIT 1',
    [payload.pid]
  );
  if (!row) return null;

  return {
    id: row.id,
    name: row.name,
    rollNumber: row.roll_number,
    email: row.email,
    expiresAt: payload.exp,
  };
}
