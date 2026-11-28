import { describe, expect, it } from 'vitest';
import { comprar } from '../../src/tickets/purchase.js';
import {
  buscarIngressoPorCodigo,
  buscarIngressoPorId,
  buscarPagamentoDoIngresso,
  contarIngressosPorStatus,
  listarIngressosDoEvento,
  listarIngressosDoParticipante,
} from '../../src/tickets/repository.js';
import { transicionarIngresso } from '../../src/tickets/transitions.js';
import { novoEvento, setupDb } from './helpers.js';

const CARTAO = '4000000000000003';
function criar(db: ReturnType<typeof setupDb>['db'], e: string, canal: 'api' | 'vitrine', n: number) {
  const r = comprar(db, e, { email: `c${n}@example.com`, participanteId: canal === 'vitrine' ? 'usr_part' : undefined }, CARTAO, canal);
  if (r.resultado !== 'criado') throw new Error(r.resultado);
  return r.ingresso;
}

describe('consultas', () => {
  it('busca_por_id_e_pagamento', () => {
    const { db } = setupDb();
    const t = criar(db, novoEvento(db, { capacity: 3 }), 'api', 1);
    expect(buscarIngressoPorId(db, t.id)).toEqual(t);
    expect(buscarIngressoPorId(db, 'tkt_zzzzzzzz')).toBeNull();
    expect(buscarPagamentoDoIngresso(db, t.id)).toMatchObject({ ticketId: t.id, cardLast4: '0003' });
    expect(buscarPagamentoDoIngresso(db, 'tkt_zzzzzzzz')).toBeNull();
  });

  it('consulta_por_codigo_so_dentro_do_evento', () => {
    const { db } = setupDb();
    const a = novoEvento(db, { capacity: 3 });
    const b = novoEvento(db, { capacity: 3 });
    const t = criar(db, a, 'api', 1);
    expect(buscarIngressoPorCodigo(db, a, t.code)?.id).toBe(t.id);
    expect(buscarIngressoPorCodigo(db, b, t.code)).toBeNull();
    expect(buscarIngressoPorCodigo(db, a, t.code.toLowerCase())).toBeNull();
  });

  it('lista_do_participante_mais_recente_primeiro_so_vitrine', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 10 });
    const v1 = criar(db, e, 'vitrine', 1);
    const v2 = criar(db, e, 'vitrine', 2);
    criar(db, e, 'api', 3);
    const v3 = criar(db, e, 'vitrine', 4);
    expect(listarIngressosDoParticipante(db, 'usr_part').map((t) => t.id)).toEqual([v3.id, v2.id, v1.id]);
    expect(listarIngressosDoParticipante(db, 'usr_orgA')).toEqual([]);
  });

  it('lista_do_evento_mais_antigo_primeiro', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 10 });
    const a = criar(db, e, 'api', 1);
    const b = criar(db, e, 'vitrine', 2);
    expect(listarIngressosDoEvento(db, e).map((t) => t.id)).toEqual([a.id, b.id]);
  });

  it('contagem_por_status_tem_5_chaves', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 10 });
    expect(contarIngressosPorStatus(db, e)).toEqual({ pending: 0, confirmed: 0, declined: 0, cancelled: 0, refunded: 0 });
    const a = criar(db, e, 'api', 1);
    criar(db, e, 'api', 2);
    transicionarIngresso(db, a.id, 'pending', 'confirmed');
    expect(contarIngressosPorStatus(db, e)).toEqual({ pending: 1, confirmed: 1, declined: 0, cancelled: 0, refunded: 0 });
  });
});
