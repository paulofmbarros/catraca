import { describe, expect, it } from 'vitest';
import { atualizarEvento } from '../../../src/events/edit/atualizar.js';
import { inserirIngresso, novoEvento, setupDb } from '../../tickets/helpers.js';

const valor = (over: Partial<{ name: string; capacity: number; priceCents: number }> = {}) => ({
  name: 'Novo nome',
  startsAt: '2099-02-01T00:00:00.000Z',
  location: 'Novo local',
  capacity: 5,
  priceCents: 15000,
  ...over,
});
const linha = (db: ReturnType<typeof setupDb>['db'], id: string) =>
  db.prepare('SELECT name, starts_at, location, capacity, price_cents, status, organizer_id FROM events WHERE id = ?').get(id);

describe('atualizarEvento', () => {
  it('atualizar_grava_quatro_campos_e_lotacao', () => {
    const { db } = setupDb();
    const id = novoEvento(db);
    expect(atualizarEvento(db, id, valor())).toEqual({ ok: true });
    expect(linha(db, id)).toEqual({ name: 'Novo nome', starts_at: '2099-02-01T00:00:00.000Z', location: 'Novo local', capacity: 5, price_cents: 15000, status: 'published', organizer_id: 'usr_orgA' });
  });
  it('atualizar_abaixo_das_ocupadas_devolve_n e desfaz o resto (savepoint)', () => {
    const { db } = setupDb();
    const id = novoEvento(db);
    inserirIngresso(db, id, { status: 'pending' });
    inserirIngresso(db, id, { status: 'pending' });
    const antes = linha(db, id);
    expect(atualizarEvento(db, id, valor({ capacity: 1 }))).toEqual({ ok: false, motivo: 'abaixo_das_ocupadas', ocupadas: 2 });
    expect(linha(db, id)).toEqual(antes);
  });
  it('atualizar_lotacao_aninhada_vira_savepoint: rejeição depois da lotação também desfaz a lotação', () => {
    const { db } = setupDb();
    const id = novoEvento(db);
    db.exec("CREATE TRIGGER t_falha BEFORE UPDATE OF price_cents ON events BEGIN SELECT RAISE(ABORT, 'falha'); END");
    expect(() => atualizarEvento(db, id, valor())).toThrow();
    expect((linha(db, id) as { capacity: number }).capacity).toBe(2);
    expect(db.inTransaction).toBe(false);
  });
  it('atualizar_igual_as_ocupadas_aceita', () => {
    const { db } = setupDb();
    const id = novoEvento(db, { capacity: 3 });
    inserirIngresso(db, id, { status: 'pending' });
    const t = inserirIngresso(db, id, { status: 'pending' });
    db.prepare("UPDATE tickets SET status='confirmed' WHERE id=?").run(t);
    expect(atualizarEvento(db, id, valor({ capacity: 2 }))).toEqual({ ok: true });
  });
  it('atualizar_lotacao_igual_nao_chama_alterar', () => {
    const { db } = setupDb();
    const id = novoEvento(db);
    db.exec("CREATE TRIGGER t_cap BEFORE UPDATE OF capacity ON events BEGIN SELECT RAISE(ABORT, 'capacity tocada'); END");
    expect(atualizarEvento(db, id, valor({ capacity: 2 }))).toEqual({ ok: true });
  });
  it('atualizar_cancelado_recusa_sem_gravar', () => {
    const { db } = setupDb();
    const id = novoEvento(db);
    db.prepare("UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(id);
    const antes = linha(db, id);
    expect(atualizarEvento(db, id, valor())).toEqual({ ok: false, motivo: 'cancelado' });
    expect(linha(db, id)).toEqual(antes);
  });
  it('atualizar_inexistente', () => {
    const { db } = setupDb();
    expect(atualizarEvento(db, 'evt_zzzzzzzz', valor())).toEqual({ ok: false, motivo: 'nao_encontrado' });
  });
  it('atualizar_nao_toca_ingressos', () => {
    const { db } = setupDb();
    const id = novoEvento(db);
    const t = inserirIngresso(db, id, { status: 'pending', price: 10000 });
    expect(atualizarEvento(db, id, valor({ priceCents: 20000 }))).toEqual({ ok: true });
    expect(db.prepare('SELECT price_paid_cents p FROM tickets WHERE id=?').get(t)).toEqual({ p: 10000 });
  });
});
