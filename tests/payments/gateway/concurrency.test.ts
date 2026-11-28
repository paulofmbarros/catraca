import { spawn } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb } from '../../../src/db/index.js';
import { aplicarPagamento } from '../../../src/payments/gateway/apply.js';
import { agendarPagamentos } from '../../../src/payments/gateway/repository.js';
import { executarCiclo } from '../../../src/payments/gateway/worker.js';
import { transicionarIngresso } from '../../../src/tickets/transitions.js';
import { novoEvento, setupDb } from '../../tickets/helpers.js';
import { comprarCom } from './helpers.js';

const FILHO = path.resolve('tests/payments/gateway/ciclo-filho.ts');
const futuro = () => new Date(Date.now() + 3_600_000);

function filho(dbPath: string): Promise<Record<string, number>> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['--import', 'tsx', FILHO, dbPath], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(JSON.parse(out.trim().split('\n').pop()!)) : reject(new Error(`filho saiu com ${code}`))));
  });
}

function contagens(db: ReturnType<typeof setupDb>['db']) {
  return db
    .prepare("SELECT count(*) n, sum(applied_at IS NOT NULL) aplicados, sum(applied_result='confirmed') conf, sum(applied_result='declined') rec FROM payments")
    .get() as { n: number; aplicados: number; conf: number; rec: number };
}

describe('concorrência', () => {
  it('duas_conexoes_mesmo_pagamento', () => {
    const { db, dbPath } = setupDb();
    const db2 = openDb(dbPath);
    const e = novoEvento(db, { capacity: 50 });
    for (let i = 0; i < 50; i++) comprarCom(db, e, i % 2 ? '0001' : '0002');
    agendarPagamentos(db);
    const aplicados = { confirmado: 0, recusado: 0 };
    for (let i = 0; i < 6; i++) {
      const r = executarCiclo(i % 2 ? db : db2, { agora: futuro });
      aplicados.confirmado += r.aplicados.confirmado;
      aplicados.recusado += r.aplicados.recusado;
      // disputa direta pelo mesmo pagamento
      for (const { ticket_id } of db.prepare('SELECT ticket_id FROM payments').all() as { ticket_id: string }[]) {
        const a = aplicarPagamento(i % 2 ? db2 : db, ticket_id, { agora: futuro });
        expect(a.resultado).toBe('ja_aplicado');
      }
    }
    expect(aplicados).toEqual({ confirmado: 25, recusado: 25 });
    expect(contagens(db)).toEqual({ n: 50, aplicados: 50, conf: 25, rec: 25 });
    db2.close();
  });

  it('dois_processos_workers', async () => {
    const { db, dbPath } = setupDb();
    const e = novoEvento(db, { capacity: 50 });
    for (let i = 0; i < 50; i++) comprarCom(db, e, i % 2 ? '0001' : '0002');
    const [a, b] = await Promise.all([filho(dbPath), filho(dbPath)]);
    expect(a.falhas! + b.falhas!).toBe(0);
    expect(a.confirmado! + b.confirmado! + a.recusado! + b.recusado!).toBe(50);
    expect(a.confirmado! + b.confirmado!).toBe(25);
    expect(contagens(db)).toEqual({ n: 50, aplicados: 50, conf: 25, rec: 25 });
  }, 60_000);

  it('disputa_com_cancelamento', () => {
    const { db, dbPath } = setupDb();
    const db2 = openDb(dbPath);
    const e = novoEvento(db, { capacity: 100 });
    for (let i = 0; i < 100; i++) {
      const id = comprarCom(db, e, '0001');
      agendarPagamentos(db);
      // intercalação: ora o cancelamento (F11 simulado) vence, ora a aplicação
      const cancelar = () => transicionarIngresso(db2, id, 'pending', 'cancelled');
      const aplicar = () => aplicarPagamento(db, id, { agora: futuro });
      if (i % 2) {
        cancelar();
        aplicar();
      } else {
        aplicar();
        cancelar();
      }
      const t = db.prepare('SELECT t.status s, p.applied_result r FROM tickets t JOIN payments p ON p.ticket_id=t.id WHERE t.id=?').get(id) as { s: string; r: string };
      if (t.s === 'cancelled') expect(t.r).toBe('discarded');
      else expect(t).toEqual({ s: 'confirmed', r: 'confirmed' });
    }
    db2.close();
  });
});
