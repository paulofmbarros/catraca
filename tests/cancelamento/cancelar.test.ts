import { describe, expect, it } from 'vitest';
import { cancelarEvento } from '../../src/cancelamento/cancelar.js';
import { buscarEventoPorId } from '../../src/events/repository.js';
import { vagasDisponiveis, vagasOcupadas } from '../../src/tickets/seats.js';
import { ingressoEm, novoEvento, setupDb } from '../tickets/helpers.js';

const status = (db: ReturnType<typeof setupDb>['db'], ev: string) =>
  (db.prepare('SELECT status, count(*) n FROM tickets WHERE event_id = ? GROUP BY status ORDER BY status').all(ev) as { status: string; n: number }[]).map((r) => `${r.status}:${r.n}`);

describe('cancelarEvento', () => {
  it('cancela_e_transiciona_todos', () => {
    const { db } = setupDb();
    const ev = novoEvento(db, { capacity: 10 });
    ingressoEm(db, ev, 'confirmed');
    ingressoEm(db, ev, 'confirmed');
    ingressoEm(db, ev, 'pending');
    ingressoEm(db, ev, 'pending');
    ingressoEm(db, ev, 'declined');
    expect(cancelarEvento(db, ev)).toEqual({ ok: true, estornados: 2, cancelados: 2 });
    const e = buscarEventoPorId(db, ev)!;
    expect(e.status).toBe('cancelled');
    expect(e.cancelledAt).not.toBeNull();
    expect(status(db, ev)).toEqual(['cancelled:2', 'declined:1', 'refunded:2']);
  });

  it('recusa_rascunho', () => {
    const { db } = setupDb();
    const ev = novoEvento(db, { publicar: false });
    expect(cancelarEvento(db, ev)).toEqual({ ok: false, motivo: 'rascunho' });
    expect(buscarEventoPorId(db, ev)!.status).toBe('draft');
  });

  it('recusa_ja_cancelado_sem_tocar', () => {
    const { db } = setupDb();
    const ev = novoEvento(db, { capacity: 5 });
    ingressoEm(db, ev, 'confirmed');
    cancelarEvento(db, ev);
    const antes = buscarEventoPorId(db, ev)!.cancelledAt;
    expect(cancelarEvento(db, ev)).toEqual({ ok: false, motivo: 'ja_cancelado' });
    expect(buscarEventoPorId(db, ev)!.cancelledAt).toBe(antes);
    expect(status(db, ev)).toEqual(['refunded:1']);
  });

  it('recusa_inexistente', () => {
    const { db } = setupDb();
    expect(cancelarEvento(db, 'evt_zzzzzzzz')).toEqual({ ok: false, motivo: 'nao_encontrado' });
  });

  it('falha_no_meio_desfaz_tudo', () => {
    const { db } = setupDb();
    const ev = novoEvento(db, { capacity: 10 });
    ingressoEm(db, ev, 'confirmed');
    ingressoEm(db, ev, 'pending');
    ingressoEm(db, ev, 'pending');
    let n = 0;
    expect(() =>
      cancelarEvento(db, ev, {
        aposTransicao: () => {
          if (++n === 2) throw new Error('boom');
        },
      }),
    ).toThrow('boom');
    expect(buscarEventoPorId(db, ev)!.status).toBe('published');
    expect(buscarEventoPorId(db, ev)!.cancelledAt).toBeNull();
    expect(status(db, ev)).toEqual(['confirmed:1', 'pending:2']);
  });

  it('transicao_recusada_desfaz_tudo', () => {
    const { db } = setupDb();
    const ev = novoEvento(db, { capacity: 10 });
    ingressoEm(db, ev, 'pending');
    ingressoEm(db, ev, 'confirmed');
    db.exec("CREATE TRIGGER zz_falha BEFORE UPDATE OF status ON tickets WHEN NEW.status='refunded' BEGIN SELECT RAISE(ABORT,'falha'); END");
    expect(() => cancelarEvento(db, ev)).toThrow();
    expect(buscarEventoPorId(db, ev)!.status).toBe('published');
    expect(status(db, ev)).toEqual(['confirmed:1', 'pending:1']);
  });

  it('evento_sem_ingressos', () => {
    const { db } = setupDb();
    const ev = novoEvento(db);
    expect(cancelarEvento(db, ev)).toEqual({ ok: true, estornados: 0, cancelados: 0 });
    expect(buscarEventoPorId(db, ev)!.status).toBe('cancelled');
  });

  it('vagas_zero_apos_cancelar', () => {
    const { db } = setupDb();
    const ev = novoEvento(db, { capacity: 5 });
    ingressoEm(db, ev, 'confirmed');
    ingressoEm(db, ev, 'pending');
    ingressoEm(db, ev, 'pending');
    cancelarEvento(db, ev);
    expect(vagasOcupadas(db, ev)).toBe(0);
    expect(vagasDisponiveis(db, buscarEventoPorId(db, ev)!)).toBe(0);
  });

  it('evento_passado_pode_cancelar', () => {
    const { db } = setupDb();
    const ev = novoEvento(db);
    db.exec(`DROP TRIGGER IF EXISTS zz_x`);
    db.prepare("UPDATE events SET starts_at = '2000-01-01T00:00:00.000Z' WHERE id = ?").run(ev);
    expect(cancelarEvento(db, ev).ok).toBe(true);
  });
});
