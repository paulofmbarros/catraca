import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDb } from '../../src/db/index.js';
import { migrate } from '../../src/db/migrate.js';
import { seed } from '../../src/db/seed.js';
import {
  clearSessionCookie, createSession, deleteSession, getSessionUser, hashToken, sessionCookie,
} from '../../src/identity/session.js';
import { authenticate, createParticipant, MSG } from '../../src/identity/users.js';

const dirs: string[] = [];
function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-f02-'));
  dirs.push(dir);
  const db = openDb(path.join(dir, 't.db'));
  migrate(db);
  seed(db);
  return db;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('sessões', () => {
  it('token_da_sessao_nao_fica_em_claro', () => {
    const db = tempDb();
    const { token } = createSession(db, 'usr_part');
    const rows = db.prepare('SELECT token_hash FROM sessions').all() as { token_hash: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).not.toBe(token);
    expect(rows[0]!.token_hash).toBe(hashToken(token));
    expect(getSessionUser(db, token)?.email).toBe('participante@catraca.test');
  });

  it('sessao_expirada_e_ignorada', () => {
    const db = tempDb();
    const { token, expiresAt } = createSession(db, 'usr_part');
    const depois = new Date(new Date(expiresAt).getTime() + 1000);
    expect(getSessionUser(db, token, depois)).toBeNull();
    expect(getSessionUser(db, token)).not.toBeNull();
  });

  it('sessão expira em 7 dias', () => {
    const db = tempDb();
    const now = new Date('2030-01-01T00:00:00.000Z');
    expect(createSession(db, 'usr_part', now).expiresAt).toBe('2030-01-08T00:00:00.000Z');
  });

  it('logout_apaga_sessao', () => {
    const db = tempDb();
    const { token } = createSession(db, 'usr_part');
    deleteSession(db, token);
    expect(db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 });
    expect(getSessionUser(db, token)).toBeNull();
    expect(clearSessionCookie()).toContain('Max-Age=0');
  });

  it('token desconhecido ou vazio é visitante', () => {
    const db = tempDb();
    expect(getSessionUser(db, 'abc')).toBeNull();
    expect(getSessionUser(db, 'x'.repeat(500))).toBeNull();
    expect(getSessionUser(db, undefined)).toBeNull();
  });

  it('cookie tem HttpOnly, SameSite=Lax, Path=/ e 7 dias', () => {
    const c = sessionCookie('tok');
    expect(c).toContain('catraca_session=tok');
    for (const a of ['HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=604800']) expect(c).toContain(a);
  });

  it('apagar usuário apaga suas sessões (cascade)', () => {
    const db = tempDb();
    createSession(db, 'usr_part');
    db.prepare('DELETE FROM users WHERE id = ?').run('usr_part');
    expect(db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 });
  });
});

describe('contas', () => {
  it('cria participante com papel participant e e-mail único sem diferenciar caixa', () => {
    const db = tempDb();
    const u = createParticipant(db, { name: 'Ana', email: 'ana@example.com', password: 'senha-12345' });
    expect(u?.role).toBe('participant');
    expect(createParticipant(db, { name: 'Outra', email: 'ANA@EXAMPLE.COM', password: 'senha-12345' })).toBeNull();
    expect(db.prepare("SELECT COUNT(*) AS n FROM users WHERE lower(email)='ana@example.com'").get()).toEqual({ n: 1 });
  });

  it('autentica com e-mail em qualquer caixa e rejeita igual para inexistente e senha errada', () => {
    const db = tempDb();
    expect(authenticate(db, 'PARTICIPANTE@CATRACA.TEST', 'Participante-1')?.id).toBe('usr_part');
    expect(authenticate(db, 'participante@catraca.test', 'errada')).toBeNull();
    expect(authenticate(db, 'ninguem@example.com', 'qualquer-coisa')).toBeNull();
    expect(MSG.badCredentials).toBe('E-mail ou senha incorretos');
  });
});
