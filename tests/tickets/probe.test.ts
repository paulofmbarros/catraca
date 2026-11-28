import { describe, expect, it } from 'vitest';
import { sonda } from './probe-helpers.js';
import { novoEvento, setupDb } from './helpers.js';

describe('sonda', () => {
  it('probe_comprar_saida_e_sem_cartao', () => {
    const { db, dbPath } = setupDb();
    const e = novoEvento(db, { capacity: 3 });
    const r = sonda(dbPath, 'comprar', e, 'ana@example.com', '4111111111111113', 'api');
    expect(r.codigo).toBe(0);
    expect(r.stdout.trim().split('\n')).toHaveLength(1);
    expect(r.stdout).not.toContain('4111111111111113');
    expect(r.json).toMatchObject({ resultado: 'criado', status: 'pending' });
    expect(r.json.ticketId).toMatch(/^tkt_[a-z0-9]{8}$/);
    expect(r.json.code).toMatch(/^[A-Z0-9]{8}$/);
    expect(typeof r.json.ms).toBe('number');
    const t = sonda(dbPath, 'ingresso', r.json.ticketId);
    expect(t.json).toMatchObject({ id: r.json.ticketId, cardLast4: '1113', checkedIn: false, pricePaidCents: 10000 });
    expect(t.stdout).not.toContain('4111111111111113');
    expect(sonda(dbPath, 'vagas', e).json).toMatchObject({ capacity: 3, ocupadas: 1, disponiveis: 2, status: 'published' });
    expect(sonda(dbPath, 'contar', e).json).toEqual({ pending: 1, confirmed: 0, declined: 0, cancelled: 0, refunded: 0 });
    expect(sonda(dbPath, 'lotacao', e, '1').json).toEqual({ ok: true, lotacao: 1 });
    expect(sonda(dbPath, 'lotacao', e, '0').json).toEqual({ ok: false, motivo: 'lotacao_invalida' });
  }, 60_000);

  it('probe_resultados_de_dominio', () => {
    const { db, dbPath } = setupDb();
    const e = novoEvento(db, { capacity: 1 });
    expect(sonda(dbPath, 'comprar', e, '', '123', 'api').json).toMatchObject({ resultado: 'invalid_request', campos: ['email', 'cartao'] });
    expect(sonda(dbPath, 'comprar', 'evt_zzzzzzzz', 'a@example.com', '4000000000000003', 'api').json.resultado).toBe('event_not_available');
    expect(sonda(dbPath, 'comprar', e, 'a@example.com', '4000000000000003', 'api').json.resultado).toBe('criado');
    expect(sonda(dbPath, 'comprar', e, 'b@example.com', '4000000000000003', 'api').json.resultado).toBe('sold_out');
  }, 60_000);

  it('probe_erro_de_uso_sai_com_1', () => {
    const { dbPath } = setupDb();
    for (const args of [['nada'], [], ['comprar', 'evt_x'], ['vagas'], ['comprar', 'evt_x', 'a@b.co', '4000000000000003', 'xx'], ['vagas', 'evt_zzzzzzzz'], ['ingresso', 'tkt_zzzzzzzz']]) {
      const r = sonda(dbPath, ...args);
      expect(r.codigo, args.join(' ')).toBe(1);
      expect(r.json).toHaveProperty('erro');
    }
  }, 60_000);
});
