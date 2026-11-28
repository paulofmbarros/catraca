import { describe, expect, it } from 'vitest';
import { TODOS_STATUS_INGRESSO, TRANSICOES_PERMITIDAS, type StatusIngresso } from '../../src/tickets/model.js';
import { buscarIngressoPorId } from '../../src/tickets/repository.js';
import { marcarCheckIn, transicionarIngresso } from '../../src/tickets/transitions.js';
import { ingressoEm, novoEvento, setupDb } from './helpers.js';

const st = (db: Parameters<typeof buscarIngressoPorId>[0], id: string) => buscarIngressoPorId(db, id)!.status;

describe('transições (INV-2)', () => {
  it('transicoes_permitidas_ok', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 10 });
    for (const [de, para] of TRANSICOES_PERMITIDAS) {
      const id = ingressoEm(db, e, de);
      expect(transicionarIngresso(db, id, de, para)).toEqual({ ok: true });
      expect(st(db, id)).toBe(para);
    }
  });

  it('transicoes_invalidas_matriz_completa', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 50 });
    let n = 0;
    for (const de of TODOS_STATUS_INGRESSO) {
      for (const para of TODOS_STATUS_INGRESSO) {
        if (TRANSICOES_PERMITIDAS.some(([d, p]) => d === de && p === para)) continue;
        n++;
        const id = ingressoEm(db, e, de);
        expect(transicionarIngresso(db, id, de, para), `${de}->${para}`).toEqual({ ok: false, motivo: 'transicao_invalida' });
        expect(st(db, id)).toBe(de);
      }
    }
    expect(n).toBe(21);
  });

  it('transicao_status_divergente', () => {
    const { db } = setupDb();
    const id = ingressoEm(db, novoEvento(db), 'pending');
    expect(transicionarIngresso(db, id, 'confirmed', 'refunded')).toEqual({ ok: false, motivo: 'status_divergente', statusAtual: 'pending' });
    expect(st(db, id)).toBe('pending');
  });

  it('transicao_nao_encontrado', () => {
    const { db } = setupDb();
    expect(transicionarIngresso(db, 'tkt_zzzzzzzz', 'pending', 'confirmed')).toEqual({ ok: false, motivo: 'nao_encontrado' });
  });

  it('transicao_resposta_tardia_nao_ressuscita', () => {
    const { db } = setupDb();
    const id = ingressoEm(db, novoEvento(db), 'pending');
    expect(transicionarIngresso(db, id, 'pending', 'cancelled')).toEqual({ ok: true });
    expect(transicionarIngresso(db, id, 'pending', 'confirmed')).toEqual({ ok: false, motivo: 'status_divergente', statusAtual: 'cancelled' });
    expect(st(db, id)).toBe('cancelled');
  });

  it('transicao_terminais_nunca_mudam', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 20 });
    for (const terminal of ['cancelled', 'refunded'] as StatusIngresso[]) {
      const id = ingressoEm(db, e, terminal);
      for (const para of TODOS_STATUS_INGRESSO) {
        expect(transicionarIngresso(db, id, terminal, para).ok).toBe(false);
        expect(transicionarIngresso(db, id, 'pending', para).ok).toBe(false);
      }
      expect(st(db, id)).toBe(terminal);
    }
  });

  it('marcar_checkin_so_confirmado_uma_vez', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 10 });
    const id = ingressoEm(db, e, 'pending');
    expect(marcarCheckIn(db, id)).toBe(false);
    transicionarIngresso(db, id, 'pending', 'confirmed');
    expect(marcarCheckIn(db, id)).toBe(true);
    expect(marcarCheckIn(db, id)).toBe(false);
    expect(marcarCheckIn(db, ingressoEm(db, e, 'declined'))).toBe(false);
    expect(marcarCheckIn(db, 'tkt_zzzzzzzz')).toBe(false);
  });

  it('checkin_nao_altera_status_e_sobrevive_a_estorno', () => {
    const { db } = setupDb();
    const id = ingressoEm(db, novoEvento(db), 'pending');
    transicionarIngresso(db, id, 'pending', 'confirmed');
    marcarCheckIn(db, id);
    expect(buscarIngressoPorId(db, id)).toMatchObject({ status: 'confirmed', checkedIn: true });
    transicionarIngresso(db, id, 'confirmed', 'refunded');
    expect(buscarIngressoPorId(db, id)).toMatchObject({ status: 'refunded', checkedIn: true });
  });
});
