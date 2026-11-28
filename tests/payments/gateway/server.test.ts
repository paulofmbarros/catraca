import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDb } from '../../../src/db/index.js';
import { migrate } from '../../../src/db/migrate.js';
import { seed } from '../../../src/db/seed.js';
import { buscarIngressoPorId } from '../../../src/tickets/repository.js';
import { novoEvento } from '../../tickets/helpers.js';
import { comprarCom } from './helpers.js';

const procs: ChildProcess[] = [];
const dirs: string[] = [];
afterEach(() => {
  for (const p of procs.splice(0)) p.kill('SIGKILL');
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

let porta = 3190 + Math.floor(Math.random() * 100);

async function subir(dbPath: string, env: Record<string, string>): Promise<ChildProcess> {
  const port = String(porta++);
  const p = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: { ...process.env, ...env, DB_PATH: dbPath, APP_PORT: port },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  procs.push(p);
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('servidor não subiu')), 20_000);
    p.stdout!.on('data', (d) => String(d).includes('[catraca] WEB') && (clearTimeout(t), resolve()));
    p.on('exit', () => reject(new Error('servidor saiu')));
  });
  return p;
}

function esperar(fn: () => boolean, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const fim = Date.now() + ms;
    const l = () => (fn() ? resolve(true) : Date.now() > fim ? resolve(false) : setTimeout(l, 25));
    l();
  });
}

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-srv-'));
  dirs.push(dir);
  const dbPath = path.join(dir, 't.db');
  const db = openDb(dbPath);
  migrate(db);
  seed(db);
  return { db, dbPath };
}

describe('servidor com worker', () => {
  it('servidor_resolve_compra_sozinho', async () => {
    const { db, dbPath } = setup();
    const e = novoEvento(db, { capacity: 5 });
    await subir(dbPath, { NODE_ENV: 'test', GATEWAY_DELAY_SCALE: '0.01' });
    const a = comprarCom(db, e, '0001');
    const b = comprarCom(db, e, '0002');
    const ok = await esperar(() => buscarIngressoPorId(db, a)!.status === 'confirmed' && buscarIngressoPorId(db, b)!.status === 'declined', 2000);
    expect(ok).toBe(true);
  }, 30_000);

  it('servidor_reiniciado_retoma', async () => {
    const { db, dbPath } = setup();
    const e = novoEvento(db, { capacity: 5 });
    const env = { NODE_ENV: 'test', GATEWAY_DELAY_SCALE: '0.1' }; // 0003 -> ~3 a 4 s
    const p1 = await subir(dbPath, env);
    const id = comprarCom(db, e, '0003');
    await esperar(() => (db.prepare('SELECT due_at FROM payments WHERE ticket_id=?').get(id) as { due_at: string | null }).due_at !== null, 2000);
    const due = (db.prepare('SELECT due_at FROM payments WHERE ticket_id=?').get(id) as { due_at: string }).due_at;
    p1.kill('SIGKILL');
    await new Promise((r) => p1.on('exit', r));
    expect(buscarIngressoPorId(db, id)!.status).toBe('pending');
    await subir(dbPath, env);
    expect(await esperar(() => buscarIngressoPorId(db, id)!.status === 'confirmed', 6000)).toBe(true);
    expect((db.prepare('SELECT due_at FROM payments WHERE ticket_id=?').get(id) as { due_at: string }).due_at).toBe(due);
  }, 30_000);

  it('sem_escala_em_producao', async () => {
    const { db, dbPath } = setup();
    const e = novoEvento(db, { capacity: 5 });
    await subir(dbPath, { NODE_ENV: 'production', GATEWAY_DELAY_SCALE: '0.01' });
    const id = comprarCom(db, e, '0001');
    expect(await esperar(() => buscarIngressoPorId(db, id)!.status !== 'pending', 1800)).toBe(false);
  }, 30_000);
});
