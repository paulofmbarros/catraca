import { describe, expect, it } from 'vitest';
import { setup } from '../checkin/helpers.js';
import { comprar } from '../../src/tickets/purchase.js';
import { aplicarPagamento } from '../../src/payments/gateway/index.js';
import { cancelarEvento } from '../../src/cancelamento/cancelar.js';
import { buscarEventoPorId } from '../../src/events/repository.js';
import { vagasDisponiveis } from '../../src/tickets/seats.js';
import { ingressoEm } from '../tickets/helpers.js';

const CARTAO = '4000000000000001';

describe('concorrência e gateway', () => {
  it('dois_cancelamentos_simultaneos', async () => {
    const { post, db, evento, A } = await setup();
    const ev = evento();
    ingressoEm(db, ev, 'confirmed');
    ingressoEm(db, ev, 'pending');
    const rs = await Promise.all(Array.from({ length: 10 }, () => post(`/organizer/events/${ev}/cancel`, { confirmar: 'sim' }, A)));
    const codigos = rs.map((r) => r.status).sort();
    expect(codigos.filter((s) => s === 303)).toHaveLength(1);
    expect(codigos.filter((s) => s === 409)).toHaveLength(9);
    const st = (db.prepare('SELECT status FROM tickets WHERE event_id=? ORDER BY status').all(ev) as { status: string }[]).map((r) => r.status);
    expect(st).toEqual(['cancelled', 'refunded']);
  });

  it('compras_durante_o_cancelamento', async () => {
    const { db, evento } = await setup();
    const ev = evento();
    db.prepare('UPDATE events SET capacity = 40 WHERE id = ?').run(ev);
    const tarefas: Promise<unknown>[] = [];
    const resultados: string[] = [];
    for (let i = 0; i < 30; i++) {
      tarefas.push(
        Promise.resolve().then(() => {
          resultados.push(comprar(db, ev, { email: `c${i}@example.com`, participanteId: null }, CARTAO, 'api').resultado);
        }),
      );
      if (i === 15) tarefas.push(Promise.resolve().then(() => cancelarEvento(db, ev)));
    }
    await Promise.all(tarefas);
    expect(buscarEventoPorId(db, ev)!.status).toBe('cancelled');
    const abertos = db.prepare("SELECT count(*) n FROM tickets WHERE event_id=? AND status IN ('pending','confirmed')").get(ev) as { n: number };
    expect(abertos.n).toBe(0);
    expect(resultados.every((r) => r === 'criado' || r === 'event_not_available')).toBe(true);
    const criados = resultados.filter((r) => r === 'criado').length;
    const cancelados = db.prepare("SELECT count(*) n FROM tickets WHERE event_id=? AND status='cancelled'").get(ev) as { n: number };
    expect(cancelados.n).toBe(criados);
    expect(vagasDisponiveis(db, buscarEventoPorId(db, ev)!)).toBe(0);
  });

  it('resposta_tardia_nao_altera', async () => {
    const { db, evento } = await setup();
    const ev = evento();
    const r = comprar(db, ev, { email: 'l@example.com', participanteId: null }, '4000000000000003', 'api');
    if (r.resultado !== 'criado') throw new Error('compra falhou');
    db.prepare('UPDATE payments SET due_at = ?, outcome = ? WHERE ticket_id = ?').run('2000-01-01T00:00:00.000Z', 'approved', r.ingresso.id);
    cancelarEvento(db, ev);
    expect(aplicarPagamento(db, r.ingresso.id).resultado).toBe('descartado');
    expect((db.prepare('SELECT status FROM tickets WHERE id=?').get(r.ingresso.id) as { status: string }).status).toBe('cancelled');
    expect((db.prepare('SELECT applied_result r FROM payments WHERE ticket_id=?').get(r.ingresso.id) as { r: string }).r).toBe('discarded');
  });

  it('gateway_aprova_antes_do_cancelamento', async () => {
    const { db, evento } = await setup();
    const ev = evento();
    const r = comprar(db, ev, { email: 'l@example.com', participanteId: null }, CARTAO, 'api');
    if (r.resultado !== 'criado') throw new Error('compra falhou');
    db.prepare('UPDATE payments SET due_at = ?, outcome = ? WHERE ticket_id = ?').run('2000-01-01T00:00:00.000Z', 'approved', r.ingresso.id);
    expect(aplicarPagamento(db, r.ingresso.id).resultado).toBe('confirmado');
    cancelarEvento(db, ev);
    expect((db.prepare('SELECT status FROM tickets WHERE id=?').get(r.ingresso.id) as { status: string }).status).toBe('refunded');
  });
});
