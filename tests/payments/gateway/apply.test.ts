import { describe, expect, it } from 'vitest';
import { aplicarPagamento } from '../../../src/payments/gateway/apply.js';
import { agendarPagamentos, buscarPagamentoGateway } from '../../../src/payments/gateway/repository.js';
import { comprar } from '../../../src/tickets/purchase.js';
import { buscarIngressoPorId } from '../../../src/tickets/repository.js';
import { vagasOcupadas } from '../../../src/tickets/seats.js';
import { transicionarIngresso } from '../../../src/tickets/transitions.js';
import { erro, novoEvento, setupDb } from '../../tickets/helpers.js';
import { comprarCom } from './helpers.js';

const futuro = () => new Date(Date.now() + 3_600_000);
const status = (db: Parameters<typeof buscarIngressoPorId>[0], id: string) => buscarIngressoPorId(db, id)!.status;

function pronto(final4: string, capacity = 3) {
  const { db } = setupDb();
  const e = novoEvento(db, { capacity });
  const id = comprarCom(db, e, final4);
  agendarPagamentos(db);
  return { db, e, id };
}

describe('aplicarPagamento', () => {
  it('aprovado_confirma', () => {
    const { db, e, id } = pronto('0001');
    const antes = vagasOcupadas(db, e);
    expect(aplicarPagamento(db, id, { agora: futuro })).toEqual({ resultado: 'confirmado' });
    expect(status(db, id)).toBe('confirmed');
    expect(buscarPagamentoGateway(db, id)!.appliedResult).toBe('confirmed');
    expect(vagasOcupadas(db, e)).toBe(antes);
  });

  it('recusado_libera_vaga', () => {
    const { db, e, id } = pronto('0002', 1);
    expect(aplicarPagamento(db, id, { agora: futuro })).toEqual({ resultado: 'recusado' });
    expect(status(db, id)).toBe('declined');
    expect(vagasOcupadas(db, e)).toBe(0);
    expect(comprar(db, e, { email: 'n@example.com' }, '4000000000000001', 'api').resultado).toBe('criado');
  });

  it('nao_vencido_nao_aplica', () => {
    const { db, id } = pronto('0001');
    expect(aplicarPagamento(db, id)).toEqual({ resultado: 'nao_vencido' });
    expect(status(db, id)).toBe('pending');
    expect(buscarPagamentoGateway(db, id)!.appliedAt).toBeNull();
  });

  it('nao_agendado_e_nao_vencido', () => {
    const { db } = setupDb();
    const id = comprarCom(db, novoEvento(db), '0001');
    expect(aplicarPagamento(db, id, { agora: futuro })).toEqual({ resultado: 'nao_vencido' });
  });

  it('tardia_cancelado_descarta', () => {
    const { db, id } = pronto('0003');
    transicionarIngresso(db, id, 'pending', 'cancelled');
    expect(aplicarPagamento(db, id, { agora: futuro })).toEqual({ resultado: 'descartado', statusAtual: 'cancelled' });
    expect(status(db, id)).toBe('cancelled');
    expect(buscarPagamentoGateway(db, id)!.appliedResult).toBe('discarded');
  });

  it('tardia_estornado_descarta', () => {
    const { db, id } = pronto('0003');
    // F11 estornaria um confirmado; aqui simulamos o estado final.
    db.prepare("UPDATE tickets SET status='confirmed' WHERE id=?").run(id);
    transicionarIngresso(db, id, 'confirmed', 'refunded');
    expect(aplicarPagamento(db, id, { agora: futuro })).toMatchObject({ resultado: 'descartado', statusAtual: 'refunded' });
    expect(status(db, id)).toBe('refunded');
  });

  it('tardia_para_aprovado_e_recusado', () => {
    for (const f of ['0001', '0002']) {
      const { db, id } = pronto(f);
      transicionarIngresso(db, id, 'pending', 'cancelled');
      expect(aplicarPagamento(db, id, { agora: futuro }).resultado).toBe('descartado');
      expect(status(db, id)).toBe('cancelled');
    }
  });

  it('aplica_uma_vez', () => {
    const { db, id } = pronto('0001');
    expect(aplicarPagamento(db, id, { agora: futuro }).resultado).toBe('confirmado');
    const p = buscarPagamentoGateway(db, id);
    expect(aplicarPagamento(db, id, { agora: futuro })).toEqual({ resultado: 'ja_aplicado' });
    expect(buscarPagamentoGateway(db, id)).toEqual(p);
    expect(aplicarPagamento(db, 'tkt_inexist', { agora: futuro })).toEqual({ resultado: 'ja_aplicado' });
  });

  it('falha_desfaz_tudo', () => {
    const { db, id } = pronto('0001');
    db.exec("CREATE TRIGGER zz BEFORE UPDATE OF applied_at ON payments BEGIN SELECT RAISE(ABORT,'falha_simulada'); END");
    expect(erro(() => aplicarPagamento(db, id, { agora: futuro }))).toContain('falha_simulada');
    expect(status(db, id)).toBe('pending');
    expect(buscarPagamentoGateway(db, id)!.appliedAt).toBeNull();
    db.exec('DROP TRIGGER zz');
    expect(aplicarPagamento(db, id, { agora: futuro }).resultado).toBe('confirmado');
  });

  it('ingresso_inexistente_descarta', () => {
    const { db } = setupDb();
    db.pragma('foreign_keys = OFF');
    db.prepare("INSERT INTO payments (ticket_id, card_last4, due_at, outcome) VALUES ('tkt_fantasma', '0001', '2000-01-01T00:00:00.000Z', 'approved')").run();
    expect(aplicarPagamento(db, 'tkt_fantasma')).toEqual({ resultado: 'descartado' });
    expect(buscarPagamentoGateway(db, 'tkt_fantasma')!.appliedResult).toBe('discarded');
  });
});
