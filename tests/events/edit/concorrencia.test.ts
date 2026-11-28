import { spawn } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { atualizarEvento } from '../../../src/events/edit/atualizar.js';
import { novoEvento, setupDb } from '../../tickets/helpers.js';

const PROBE = path.resolve('src/tickets/probe.ts');
const T = 120_000;
const valor = (capacity: number, name = 'Jazz') => ({ name, startsAt: '2099-02-01T00:00:00.000Z', location: 'L', capacity, priceCents: 1000 });

function rajada(dbPath: string, evento: string, n: number): Promise<any> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['--import', 'tsx', PROBE, 'rajada', evento, String(n)], { env: { ...process.env, DB_PATH: dbPath, NODE_ENV: 'test' } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.on('error', reject);
    p.on('close', () => resolve(JSON.parse(out.trim().split('\n').pop() ?? 'null')));
  });
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const estado = (db: ReturnType<typeof setupDb>['db'], e: string) => ({
  cap: (db.prepare('SELECT capacity c FROM events WHERE id=?').get(e) as { c: number }).c,
  occ: (db.prepare("SELECT count(*) n FROM tickets WHERE event_id=? AND status IN ('pending','confirmed')").get(e) as { n: number }).n,
});

describe('edição concorrente', () => {
  it('concorrencia_edicao_x_compras_nunca_excede', async () => {
    const { db, dbPath } = setupDb();
    for (let i = 0; i < 4; i++) {
      const e = novoEvento(db, { capacity: 10 });
      const p = rajada(dbPath, e, 20);
      await sleep(200);
      const r = atualizarEvento(db, e, valor(4));
      const out = await p;
      expect(out.outros).toBe(0);
      const { cap, occ } = estado(db, e);
      expect(occ).toBeLessThanOrEqual(cap);
      if (r.ok) expect(cap).toBe(4);
      else {
        expect(r).toMatchObject({ motivo: 'abaixo_das_ocupadas' });
        expect(cap).toBe(10);
      }
    }
  }, T);

  it('concorrencia_edicao_x_cancelamento', () => {
    const { db } = setupDb();
    const e = novoEvento(db);
    expect(atualizarEvento(db, e, valor(3, 'antes')).ok).toBe(true);
    db.prepare("UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(e);
    expect(atualizarEvento(db, e, valor(5, 'depois'))).toEqual({ ok: false, motivo: 'cancelado' });
    expect(db.prepare('SELECT name, capacity FROM events WHERE id=?').get(e)).toEqual({ name: 'antes', capacity: 3 });
  });
});
