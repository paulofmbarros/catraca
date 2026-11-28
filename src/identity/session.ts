// Sessões de login (F02). O token vai ao cliente em base64url; no banco fica só o SHA-256.
import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '../db/index.js';

export const SESSION_COOKIE = 'catraca_session';
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: 'participant' | 'organizer';
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Cria a sessão e devolve o token em claro (única vez em que ele existe fora do cliente). */
export function createSession(db: Db, userId: string, now: Date = new Date()): { token: string; expiresAt: string } {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    hashToken(token),
    userId,
    expiresAt,
  );
  deleteExpiredSessions(db, now);
  return { token, expiresAt };
}

/** Usuário dono da sessão, ou null se o token não existe ou a sessão expirou. */
export function getSessionUser(db: Db, token: string | undefined, now: Date = new Date()): SessionUser | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(hashToken(token), now.toISOString()) as SessionUser | undefined;
  return row ?? null;
}

export function deleteSession(db: Db, token: string | undefined): void {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

export function deleteExpiredSessions(db: Db, now: Date = new Date()): void {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString());
}

const COOKIE_ATTRS = 'HttpOnly; SameSite=Lax; Path=/';

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; ${COOKIE_ATTRS}; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; ${COOKIE_ATTRS}; Max-Age=0`;
}
