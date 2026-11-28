import { describe, expect, it } from 'vitest';
import { agendarPagamentos, buscarPagamentoGateway } from '../../../src/payments/gateway/repository.js';
import { comprar } from '../../../src/tickets/purchase.js';
import { novoEvento, setupDb } from '../../tickets/helpers.js';
import type { Db } from '../../../src/db/index.js';

export function comprarCom(db: Db, evento: string, final4: string, agora?: () => Date): string {
  const r = comprar(db, evento, { email: `x${Math.random().toString(36).slice(2)}@example.com` }, `400000000000${final4}`, 'api', { agora });
  if (r.resultado !== 'criado') throw new Error(r.resultado);
  // `comprar` só aceita relógio para o ingresso; o pagamento nasce com o relógio do banco.
  if (agora) db.prepare('UPDATE payments SET created_at = ? WHERE ticket_id = ?').run(agora().toISOString(), r.ingresso.id);
  return r.ingresso.id;
}

describe('agendamento', () => {
  it('agenda_por_final_do_cartao', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 10 });
    const esperado: Record<string, [string, number, number]> = {
      '0001': ['approved', 2000, 4500],
      '0002': ['declined', 2000, 4500],
      '0003': ['approved', 30500, 39500],
      '0004': ['declined', 30500, 39500],
      '0009': ['declined', 2000, 4500],
    };
    const ids = Object.keys(esperado).map((f) => [f, comprarCom(db, e, f)] as const);
    expect(agendarPagamentos(db).agendados).toBe(5);
    for (const [f, id] of ids) {
      const p = buscarPagamentoGateway(db, id)!;
      const [outcome, min, max] = esperado[f]!;
      expect(p.outcome).toBe(outcome);
      const d = Date.parse(p.dueAt!) - Date.parse(p.createdAt);
      expect(d).toBeGreaterThanOrEqual(min);
      expect(d).toBeLessThanOrEqual(max);
    }
  });

  it('due_at_parte_de_created_at', () => {
    const { db } = setupDb();
    const e = novoEvento(db);
    const id = comprarCom(db, e, '0001', () => new Date(Date.now() - 60_000));
    agendarPagamentos(db);
    const p = buscarPagamentoGateway(db, id)!;
    const d = Date.parse(p.dueAt!) - Date.parse(p.createdAt);
    expect(d).toBeGreaterThanOrEqual(2000);
    expect(d).toBeLessThanOrEqual(4500);
    expect(Date.parse(p.dueAt!)).toBeLessThan(Date.now());
  });

  it('nao_sorteia_de_novo', () => {
    const { db } = setupDb();
    const id = comprarCom(db, novoEvento(db), '0001');
    agendarPagamentos(db, { rng: () => 0.1 });
    const a = buscarPagamentoGateway(db, id)!;
    expect(agendarPagamentos(db, { rng: () => 0.9 }).agendados).toBe(0);
    expect(buscarPagamentoGateway(db, id)).toEqual(a);
  });

  it('ignora_aplicados', () => {
    const { db } = setupDb();
    const id = comprarCom(db, novoEvento(db), '0001');
    db.prepare("UPDATE payments SET applied_at='2099-01-01T00:00:00.000Z', applied_result='discarded' WHERE ticket_id=?").run(id);
    expect(agendarPagamentos(db).agendados).toBe(0);
    expect(buscarPagamentoGateway(db, id)!.dueAt).toBeNull();
  });

  it('pendente_herdado_sem_f06', () => {
    const { db } = setupDb();
    const id = comprarCom(db, novoEvento(db), '0004', () => new Date(Date.now() - 3_600_000));
    expect(buscarPagamentoGateway(db, id)!.dueAt).toBeNull();
    agendarPagamentos(db);
    expect(buscarPagamentoGateway(db, id)!.dueAt).not.toBeNull();
  });
});
