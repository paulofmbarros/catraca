import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { calcularPainel } from '../../src/dashboard/painel.js';
import type { Db } from '../../src/db/index.js';
import { inserirIngresso as inserirBruto, ingressoEm, novoEvento, setupDb } from '../tickets/helpers.js';

/** Ingresso nasce pendente (gatilho); leva ao status pedido e ao check-in por UPDATE, como o fluxo real. */
function inserirIngresso(db: Db, eventId: string, over: Parameters<typeof inserirBruto>[2] = {}): string {
  const { status = 'pending', checked_in = 0, ...resto } = over;
  const id = inserirBruto(db, eventId, resto);
  if (status !== 'pending') db.prepare('UPDATE tickets SET status=? WHERE id=?').run(status, id);
  if (checked_in) db.prepare('UPDATE tickets SET checked_in=1 WHERE id=?').run(id);
  return id;
}

const zero = { confirmados: 0, pendentes: 0, checkins: 0, receitaCentavos: 0, estornados: 0 };
const p = (db: Db, id: string) => calcularPainel(db, id)!;

describe('calcularPainel (INV-4)', () => {
  it('evento_sem_ingressos', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 3 });
    expect(p(db, e)).toEqual({ ...zero, vagasDisponiveis: 3 });
  });

  it('evento_inexistente_devolve_null', () => {
    const { db } = setupDb();
    expect(calcularPainel(db, 'evt_zzzzzzzz')).toBeNull();
  });

  it('confirmados_inclui_os_checados', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    inserirIngresso(db, e, { status: 'confirmed', checked_in: 1 });
    inserirIngresso(db, e, { status: 'confirmed' });
    expect(p(db, e)).toMatchObject({ confirmados: 2, checkins: 1 });
  });

  it('checkins_so_de_confirmados', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    const t = inserirIngresso(db, e, { status: 'confirmed', checked_in: 1 });
    expect(p(db, e).checkins).toBe(1);
    db.prepare("UPDATE tickets SET status='refunded' WHERE id=?").run(t);
    inserirIngresso(db, e, { status: 'pending' });
    ingressoEm(db, e, 'declined');
    expect(p(db, e)).toMatchObject({ confirmados: 0, checkins: 0, estornados: 1, pendentes: 1 });
  });

  it('receita_usa_preco_gravado_nao_o_do_evento', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5, priceCents: 10000 });
    inserirIngresso(db, e, { status: 'confirmed', price: 10000 });
    db.prepare('UPDATE events SET price_cents=15000 WHERE id=?').run(e);
    inserirIngresso(db, e, { status: 'confirmed', price: 15000 });
    db.prepare('UPDATE events SET price_cents=99999 WHERE id=?').run(e);
    expect(p(db, e).receitaCentavos).toBe(25000);
  });

  it('receita_so_de_confirmados', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 10 });
    for (const s of ['pending', 'declined', 'cancelled', 'refunded']) ingressoEm(db, e, s);
    expect(p(db, e).receitaCentavos).toBe(0);
    ingressoEm(db, e, 'confirmed');
    expect(p(db, e).receitaCentavos).toBe(10000);
  });

  it('estornados_so_refunded', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 10 });
    for (const s of ['pending', 'confirmed', 'declined', 'cancelled', 'refunded']) ingressoEm(db, e, s);
    expect(p(db, e)).toMatchObject({ estornados: 1, confirmados: 1, pendentes: 1 });
  });

  it('recusado_nao_entra_em_confirmados_nem_receita', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 2 });
    const t = inserirIngresso(db, e);
    expect(p(db, e)).toMatchObject({ pendentes: 1, vagasDisponiveis: 1 });
    db.prepare("UPDATE tickets SET status='declined' WHERE id=?").run(t);
    expect(p(db, e)).toEqual({ ...zero, vagasDisponiveis: 2 });
  });

  it('vagas_vem_de_f04', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 6 });
    for (const s of ['pending', 'pending', 'confirmed', 'declined', 'refunded']) ingressoEm(db, e, s);
    expect(p(db, e).vagasDisponiveis).toBe(6 - 3);
  });

  it('evento_cancelado_estado_final', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    inserirIngresso(db, e, { status: 'confirmed', checked_in: 1 });
    inserirIngresso(db, e, { status: 'confirmed' });
    inserirIngresso(db, e, { status: 'pending' });
    ingressoEm(db, e, 'declined');
    db.prepare("UPDATE events SET status='cancelled', cancelled_at=? WHERE id=?").run('2099-01-01T00:00:00.000Z', e);
    db.prepare("UPDATE tickets SET status='refunded' WHERE event_id=? AND status='confirmed'").run(e);
    db.prepare("UPDATE tickets SET status='cancelled' WHERE event_id=? AND status='pending'").run(e);
    expect(p(db, e)).toEqual({ confirmados: 0, pendentes: 0, checkins: 0, vagasDisponiveis: 0, receitaCentavos: 0, estornados: 2 });
  });

  it('vitrine_e_api_somam_juntas', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 10 });
    for (const channel of ['vitrine', 'vitrine', 'api', 'api']) {
      inserirIngresso(db, e, { status: 'confirmed', channel, participant: channel === 'vitrine' ? 'usr_part' : null });
    }
    expect(p(db, e)).toMatchObject({ confirmados: 4, receitaCentavos: 40000 });
  });

  it('nao_escreve_no_banco', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    inserirIngresso(db, e, { status: 'confirmed', checked_in: 1 });
    const hash = () =>
      createHash('sha256')
        .update(JSON.stringify([db.prepare('SELECT * FROM tickets').all(), db.prepare('SELECT * FROM events').all()]))
        .digest('hex');
    const antes = hash();
    const changes = db.prepare('SELECT total_changes() n').get() as { n: number };
    calcularPainel(db, e);
    expect(hash()).toBe(antes);
    expect((db.prepare('SELECT total_changes() n').get() as { n: number }).n).toBe(changes.n);
  });

  it('rascunho_mostra_zeros_e_vagas_igual_a_lotacao', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 7, publicar: false });
    expect(p(db, e)).toEqual({ ...zero, vagasDisponiveis: 7 });
  });
});
