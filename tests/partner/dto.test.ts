import { describe, expect, it } from 'vitest';
import { eventoParaApi, ingressoParaApi } from '../../src/partner/dto.js';
import { setupDb, novoEvento } from '../tickets/helpers.js';
import { buscarEventoPorId } from '../../src/events/repository.js';
import type { Ingresso } from '../../src/tickets/model.js';

const ing = (checkedIn: boolean): Ingresso =>
  ({ id: 'tkt_aaaaaaaa', eventId: 'evt_bbbbbbbb', code: 'ABCD1234', status: 'confirmed', checkedIn, pricePaidCents: 1, channel: 'api', participantId: null, buyerEmail: 'a@b.com', createdAt: 'x' }) as Ingresso;

describe('dto', () => {
  it('evento_tem_so_cinco_chaves', () => {
    const { db } = setupDb();
    const e = buscarEventoPorId(db, novoEvento(db, { capacity: 3 }))!;
    expect(Object.keys(eventoParaApi(db, e)).sort()).toEqual(['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
    expect(eventoParaApi(db, e).availableSeats).toBe(3);
  });
  it('starts_at_com_menos_tres', () => {
    const { db } = setupDb();
    const e = buscarEventoPorId(db, novoEvento(db))!;
    expect(eventoParaApi(db, { ...e, startsAt: '2026-12-06T00:00:00.000Z' }).startsAt).toBe('2026-12-05T21:00:00-03:00');
  });
  it('checkedIn_booleano', () => {
    expect(ingressoParaApi(ing(false)).checkedIn).toBe(false);
    expect(ingressoParaApi(ing(true)).checkedIn).toBe(true);
  });
  it('ingresso_nao_vaza_dados', () => {
    expect(Object.keys(ingressoParaApi(ing(false))).sort()).toEqual(['checkedIn', 'code', 'eventId', 'status', 'ticketId']);
  });
});
