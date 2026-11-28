import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db/index.js';
import { migrate } from '../src/db/migrate.js';
import { SEED_USERS, seed } from '../src/db/seed.js';
import { verifyPassword } from '../src/lib/password.js';
import { listen } from '../src/server.js';

const dirs: string[] = [];
function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-test-'));
  dirs.push(dir);
  return openDb(path.join(dir, 'test.db'));
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('migrações e seed', () => {
  it('aplica migrações uma única vez', () => {
    const db = tempDb();
    expect(migrate(db).length).toBeGreaterThan(0);
    expect(migrate(db)).toEqual([]);
  });

  it('seed cria 2 organizadores e 1 participante e é idempotente', () => {
    const db = tempDb();
    migrate(db);
    expect(seed(db).created).toBe(3);
    expect(seed(db).created).toBe(0);
    const rows = db.prepare('SELECT role, COUNT(*) AS n FROM users GROUP BY role').all() as { role: string; n: number }[];
    expect(Object.fromEntries(rows.map((r) => [r.role, r.n]))).toEqual({ organizer: 2, participant: 1 });
  });

  it('senhas da seed ficam em hash e conferem', () => {
    const db = tempDb();
    migrate(db);
    seed(db);
    for (const u of SEED_USERS) {
      const row = db.prepare('SELECT password_hash AS h FROM users WHERE email = ?').get(u.email) as { h: string };
      expect(row.h).not.toContain(u.password);
      expect(verifyPassword(u.password, row.h)).toBe(true);
      expect(verifyPassword('errada', row.h)).toBe(false);
    }
  });
});

describe('configuração', () => {
  it('usa 3001 por padrão para web e API', () => {
    const c = loadConfig({});
    expect([c.appPort, c.webPort, c.apiPort]).toEqual([3001, 3001, 3001]);
    expect(c.gatewayMode).toBe('simulated');
  });

  it('WEB_PORT e API_PORT sobrescrevem APP_PORT', () => {
    const c = loadConfig({ APP_PORT: '4000', WEB_PORT: '4001', API_PORT: '4002' });
    expect([c.appPort, c.webPort, c.apiPort]).toEqual([4000, 4001, 4002]);
  });

  it('rejeita porta inválida', () => {
    expect(() => loadConfig({ APP_PORT: 'abc' })).toThrow(/APP_PORT/);
  });

  it('escala de atraso do gateway só vale em NODE_ENV=test', () => {
    expect(loadConfig({ NODE_ENV: 'test', GATEWAY_DELAY_SCALE: '0.01' }).gatewayDelayScale).toBe(0.01);
    expect(loadConfig({ NODE_ENV: 'production', GATEWAY_DELAY_SCALE: '0.01' }).gatewayDelayScale).toBe(1);
    expect(loadConfig({ GATEWAY_DELAY_SCALE: '0.01' }).gatewayDelayScale).toBe(1);
  });
});

describe('servidor (smoke)', () => {
  it('responde /health e / e acusa porta ocupada', async () => {
    const db = tempDb();
    migrate(db);
    const app = createApp({ config: loadConfig({}), db });
    const server = await listen(app, 0);
    const port = (server.address() as net.AddressInfo).port;
    try {
      const health = await fetch(`http://127.0.0.1:${port}/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ status: 'ok', gatewayMode: 'simulated' });
      expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200);
      await expect(listen(app, port)).rejects.toThrow(`Porta ${port} em uso; defina APP_PORT`);
    } finally {
      server.close();
    }
  });
});
