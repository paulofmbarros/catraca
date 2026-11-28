import { describe, expect, it } from 'vitest';
import { validarCheckin } from '../../src/checkin/service.js';
import { buscarIngressoPorId } from '../../src/tickets/repository.js';
import { inserirIngresso, ingressoEm, novoEvento, setupDb } from '../tickets/helpers.js';

const cancelarEvento = (db: any, id: string) =>
  db.prepare("UPDATE events SET status='cancelled', cancelled_at=? WHERE id=?").run(new Date().toISOString(), id);
const code = (db: any, id: string): string => buscarIngressoPorId(db, id)!.code;
const checked = (db: any, id: string) => buscarIngressoPorId(db, id)!.checkedIn;

describe('validarCheckin', () => {
  it('liberada_depois_ja_utilizado', () => {
    const { db } = setupDb();
    const ev = novoEvento(db);
    const t = ingressoEm(db, ev, 'confirmed');
    expect(checked(db, t)).toBeFalsy();
    expect(validarCheckin(db, ev, code(db, t)).resultado).toBe('liberado');
    expect(checked(db, t)).toBeTruthy();
    expect(validarCheckin(db, ev, code(db, t)).resultado).toBe('ja_utilizado');
    expect(buscarIngressoPorId(db, t)!.status).toBe('confirmed');
  });
  it('pendente_nao_confirmado', () => {
    const { db } = setupDb();
    const ev = novoEvento(db);
    const t = inserirIngresso(db, ev);
    expect(validarCheckin(db, ev, code(db, t)).resultado).toBe('nao_confirmado');
    expect(checked(db, t)).toBeFalsy();
  });
  it('recusado_cancelado_estornado_nao_confirmado', () => {
    const { db } = setupDb();
    const ev = novoEvento(db);
    for (const s of ['declined', 'cancelled', 'refunded']) {
      const t = ingressoEm(db, ev, s);
      expect(validarCheckin(db, ev, code(db, t)).resultado).toBe('nao_confirmado');
    }
  });
  it('codigo_inexistente_vazio_e_de_outro_evento', () => {
    const { db } = setupDb();
    const ev = novoEvento(db);
    const outro = novoEvento(db);
    const t = ingressoEm(db, outro, 'confirmed');
    for (const c of ['ZZZZZZZZ', '', '   ', code(db, t)]) expect(validarCheckin(db, ev, c).resultado).toBe('invalido');
    expect(checked(db, t)).toBeFalsy();
  });
  it('ordem_invalido_antes_de_cancelado', () => {
    const { db } = setupDb();
    const ev = novoEvento(db);
    const outro = novoEvento(db);
    const t = ingressoEm(db, outro, 'confirmed');
    cancelarEvento(db, ev);
    expect(validarCheckin(db, ev, code(db, t)).resultado).toBe('invalido');
  });
  it('ordem_cancelado_antes_de_nao_confirmado_e_ja_utilizado', () => {
    const { db } = setupDb();
    const ev = novoEvento(db);
    const ids = [ingressoEm(db, ev, 'refunded'), ingressoEm(db, ev, 'cancelled'), ingressoEm(db, ev, 'declined')];
    const usado = ingressoEm(db, ev, 'confirmed');
    db.prepare('UPDATE tickets SET checked_in=1 WHERE id=?').run(usado);
    db.prepare("UPDATE tickets SET status='refunded' WHERE id=?").run(usado);
    cancelarEvento(db, ev);
    for (const t of [...ids, usado]) expect(validarCheckin(db, ev, code(db, t)).resultado).toBe('cancelado');
  });
  it('ordem_nao_confirmado_antes_de_ja_utilizado', () => {
    const { db } = setupDb();
    const ev = novoEvento(db);
    const t = ingressoEm(db, ev, 'confirmed');
    db.prepare('UPDATE tickets SET checked_in=1 WHERE id=?').run(t);
    db.prepare("UPDATE tickets SET status='refunded' WHERE id=?").run(t);
    expect(validarCheckin(db, ev, code(db, t)).resultado).toBe('nao_confirmado');
  });
  it('normaliza_antes_de_buscar', () => {
    const { db } = setupDb();
    const ev = novoEvento(db);
    const t = ingressoEm(db, ev, 'confirmed');
    const c = code(db, t).toLowerCase();
    expect(validarCheckin(db, ev, ` ${c.slice(0, 3)} ${c.slice(3)} `).resultado).toBe('liberado');
  });
  it('curingas_e_prefixos_nao_casam', () => {
    const { db } = setupDb();
    const ev = novoEvento(db);
    const t = ingressoEm(db, ev, 'confirmed');
    const c = code(db, t);
    for (const x of ['%', '_', '*', c.slice(0, -1), c + 'A', c.slice(0, 3) + '%']) {
      expect(validarCheckin(db, ev, x).resultado).toBe('invalido');
    }
    expect(checked(db, t)).toBeFalsy();
  });
  it('falha_de_gravacao_nunca_libera', () => {
    const { db } = setupDb();
    const ev = novoEvento(db);
    const t = ingressoEm(db, ev, 'confirmed');
    db.exec(`CREATE TRIGGER t_falha BEFORE UPDATE OF checked_in ON tickets BEGIN SELECT RAISE(ABORT, 'falha'); END`);
    expect(validarCheckin(db, ev, code(db, t)).resultado).toBe('erro');
    db.exec('DROP TRIGGER t_falha');
    expect(checked(db, t)).toBeFalsy();
  });
});
