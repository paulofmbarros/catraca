import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDb } from '../../../src/db/index.js';
import { buscarPagamentoGateway } from '../../../src/payments/gateway/repository.js';
import { executarCiclo, iniciarWorker } from '../../../src/payments/gateway/worker.js';
import { buscarIngressoPorId } from '../../../src/tickets/repository.js';
import { novoEvento, setupDb } from '../../tickets/helpers.js';
import { comprarCom } from './helpers.js';

const status = (db: Parameters<typeof buscarIngressoPorId>[0], id: string) => buscarIngressoPorId(db, id)!.status;
afterEach(() => vi.useRealTimers());

describe('worker', () => {
  it('ciclo_aplica_so_vencidos', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    const a = comprarCom(db, e, '0001');
    const b = comprarCom(db, e, '0003');
    const t0 = Date.now();
    const rng = () => 0; // curta 2,0 s; longa 30,5 s
    executarCiclo(db, { rng, agora: () => new Date(t0) });
    expect([status(db, a), status(db, b)]).toEqual(['pending', 'pending']);
    executarCiclo(db, { rng, agora: () => new Date(t0 + 3000) });
    expect([status(db, a), status(db, b)]).toEqual(['confirmed', 'pending']);
    const r = executarCiclo(db, { rng, agora: () => new Date(t0 + 31_000) });
    expect(r.aplicados.confirmado).toBe(1);
    expect(status(db, b)).toBe('confirmed');
  });

  it('falha_em_um_nao_bloqueia_os_demais', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    const a = comprarCom(db, e, '0001');
    const b = comprarCom(db, e, '0001');
    db.exec(`CREATE TRIGGER zz BEFORE UPDATE OF status ON tickets WHEN OLD.id='${a}' BEGIN SELECT RAISE(ABORT,'falha_simulada'); END`);
    const logs: string[] = [];
    const futuro = () => new Date(Date.now() + 60_000);
    const r = executarCiclo(db, { agora: futuro, log: (m) => logs.push(m) });
    expect(r.falhas).toBe(1);
    expect(status(db, b)).toBe('confirmed');
    expect(status(db, a)).toBe('pending');
    expect(logs.join('\n')).toContain(`erro ao aplicar ${a}`);
    db.exec('DROP TRIGGER zz');
    expect(executarCiclo(db, { agora: futuro }).aplicados.confirmado).toBe(1);
    expect(status(db, a)).toBe('confirmed');
  });

  it('reinicio_retoma_pendentes', () => {
    const { db, dbPath } = setupDb();
    const id = comprarCom(db, novoEvento(db), '0003');
    executarCiclo(db, { rng: () => 0.5 });
    const due = buscarPagamentoGateway(db, id)!.dueAt;
    db.close();
    const db2 = openDb(dbPath);
    executarCiclo(db2, { rng: () => 0.9 });
    expect(buscarPagamentoGateway(db2, id)!.dueAt).toBe(due);
    executarCiclo(db2, { agora: () => new Date(Date.parse(due!) + 1) });
    expect(status(db2, id)).toBe('confirmed');
    db2.close();
  });

  it('queda_cobre_o_vencimento', () => {
    const { db } = setupDb();
    const id = comprarCom(db, novoEvento(db), '0001', () => new Date(Date.now() - 3_600_000));
    const w = iniciarWorker(db);
    w.parar();
    expect(status(db, id)).toBe('confirmed');
  });

  it('intervalo_padrao_250ms_e_parar', () => {
    vi.useFakeTimers();
    const { db } = setupDb();
    const id = comprarCom(db, novoEvento(db), '0001', () => new Date(Date.now() - 3_600_000));
    const w = iniciarWorker(db); // ciclo imediato agenda; aplicação no próximo se due já passou
    const nova = comprarCom(db, novoEvento(db), '0001', () => new Date(Date.now() - 3_600_000));
    expect(status(db, nova)).toBe('pending');
    vi.advanceTimersByTime(249);
    expect(status(db, nova)).toBe('pending');
    vi.advanceTimersByTime(1);
    expect(status(db, nova)).toBe('confirmed');
    w.parar();
    const depois = comprarCom(db, novoEvento(db), '0001', () => new Date(Date.now() - 3_600_000));
    vi.advanceTimersByTime(2000);
    expect(status(db, depois)).toBe('pending');
    expect(status(db, id)).toBe('confirmed');
  });

  it('sem_reentrada', () => {
    vi.useFakeTimers();
    const { db } = setupDb();
    comprarCom(db, novoEvento(db), '0001');
    db.exec("CREATE TRIGGER zz BEFORE UPDATE OF status ON tickets BEGIN SELECT RAISE(ABORT,'falha_simulada'); END");
    const logs: string[] = [];
    const w = iniciarWorker(db, {
      agora: () => new Date(Date.now() + 60_000),
      log: (m) => {
        logs.push(m);
        if (logs.length === 1) vi.advanceTimersByTime(250); // dispara o timer no meio do ciclo
      },
    });
    expect(logs).toHaveLength(1); // o disparo durante o ciclo foi ignorado
    w.parar();
  });

  it('sem_cartao_em_log', () => {
    const { db } = setupDb();
    const e = novoEvento(db);
    comprarCom(db, e, '0001');
    db.exec("CREATE TRIGGER zz BEFORE UPDATE OF status ON tickets BEGIN SELECT RAISE(ABORT,'falha_simulada'); END");
    const logs: string[] = [];
    executarCiclo(db, { agora: () => new Date(Date.now() + 60_000), log: (m) => logs.push(m) });
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.join('\n')).not.toMatch(/\d{16}/);
  });
});
