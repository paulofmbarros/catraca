import { describe, expect, it } from 'vitest';
import { buscarEventoPorId } from '../../src/events/repository.js';
import { alterarLotacao, vagasDisponiveis, vagasOcupadas } from '../../src/tickets/seats.js';
import { ingressoEm, inserirIngresso, novoEvento, setupDb } from './helpers.js';

const disp = (db: Parameters<typeof vagasDisponiveis>[0], id: string) => vagasDisponiveis(db, buscarEventoPorId(db, id)!);

describe('vagas e lotação (INV-1)', () => {
  it('vagas_lotacao_2_uma_e_duas_compras', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 2 });
    expect([vagasOcupadas(db, e), disp(db, e)]).toEqual([0, 2]);
    inserirIngresso(db, e);
    expect([vagasOcupadas(db, e), disp(db, e)]).toEqual([1, 1]);
    inserirIngresso(db, e);
    expect([vagasOcupadas(db, e), disp(db, e)]).toEqual([2, 0]);
  });

  it('vagas_contam_pendente_e_confirmado_nao_recusado', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 10 });
    for (const s of ['pending', 'confirmed', 'declined', 'cancelled', 'refunded']) ingressoEm(db, e, s);
    expect(vagasOcupadas(db, e)).toBe(2);
    expect(vagasOcupadas(db, 'evt_zzzzzzzz')).toBe(0);
  });

  it('vagas_evento_cancelado_zero', () => {
    const { db } = setupDb();
    const vazio = novoEvento(db, { capacity: 5 });
    const comIng = novoEvento(db, { capacity: 5 });
    inserirIngresso(db, comIng);
    for (const e of [vazio, comIng]) db.prepare("UPDATE events SET status='cancelled', cancelled_at=? WHERE id=?").run('2099-01-01T00:00:00.000Z', e);
    expect(disp(db, vazio)).toBe(0);
    expect(disp(db, comIng)).toBe(0);
  });

  it('vagas_nunca_negativas', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 3 });
    inserirIngresso(db, e);
    inserirIngresso(db, e);
    db.exec('DROP TRIGGER trg_events_lotacao_minima');
    db.prepare('UPDATE events SET capacity=1 WHERE id=?').run(e);
    expect(disp(db, e)).toBe(0);
  });

  it('alterar_lotacao_recusa_abaixo_das_ocupadas', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 2 });
    inserirIngresso(db, e);
    inserirIngresso(db, e);
    expect(alterarLotacao(db, e, 1)).toEqual({ ok: false, motivo: 'abaixo_das_ocupadas', ocupadas: 2 });
    expect(buscarEventoPorId(db, e)!.capacity).toBe(2);
  });

  it('alterar_lotacao_aceita_igual_e_maior', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 2 });
    inserirIngresso(db, e);
    inserirIngresso(db, e);
    expect(alterarLotacao(db, e, 2)).toEqual({ ok: true, lotacao: 2 });
    expect(alterarLotacao(db, e, 3)).toEqual({ ok: true, lotacao: 3 });
    expect(disp(db, e)).toBe(1);
  });

  it('alterar_lotacao_invalida_e_cancelada_e_inexistente', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 2 });
    for (const v of [0, 1.5, -1, 'x' as unknown as number, NaN]) {
      expect(alterarLotacao(db, e, v)).toEqual({ ok: false, motivo: 'lotacao_invalida' });
    }
    expect(alterarLotacao(db, 'evt_zzzzzzzz', 3)).toEqual({ ok: false, motivo: 'nao_encontrado' });
    db.prepare("UPDATE events SET status='cancelled', cancelled_at=? WHERE id=?").run('2099-01-01T00:00:00.000Z', e);
    expect(alterarLotacao(db, e, 9)).toEqual({ ok: false, motivo: 'evento_cancelado' });
    expect(buscarEventoPorId(db, e)!.capacity).toBe(2);
  });

  it('alterar_lotacao_libera_com_recusa', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 2 });
    const a = inserirIngresso(db, e);
    inserirIngresso(db, e);
    expect(alterarLotacao(db, e, 1).ok).toBe(false);
    db.prepare("UPDATE tickets SET status='declined' WHERE id=?").run(a);
    expect(alterarLotacao(db, e, 1)).toEqual({ ok: true, lotacao: 1 });
  });
});
