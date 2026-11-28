import { describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { STATUS_OCUPAM_VAGA, TODOS_STATUS_INGRESSO, transicaoPermitida } from '../../src/tickets/model.js';
import { erro, inserirIngresso, novoEvento, setupDb } from './helpers.js';

describe('migração 0004 (ingressos)', () => {
  it('migracao_cria_tabelas_e_indices', () => {
    const { db } = setupDb();
    const nomes = (tipo: string) =>
      (db.prepare('SELECT name FROM sqlite_master WHERE type=? ORDER BY name').all(tipo) as { name: string }[]).map((r) => r.name);
    expect(nomes('table')).toEqual(expect.arrayContaining(['tickets', 'payments']));
    expect(nomes('index')).toEqual(expect.arrayContaining(['ux_tickets_code', 'ix_tickets_event_status', 'ix_tickets_participant']));
    const trg = nomes('trigger');
    expect(trg.filter((n) => n.startsWith('trg_tickets_'))).toHaveLength(5);
    expect(trg).toContain('trg_events_lotacao_minima');
    expect(migrate(db)).toEqual([]);
  });

  it('ingresso_nasce_pendente_por_gatilho', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    expect(erro(() => inserirIngresso(db, e, { status: 'confirmed' }))).toContain('ingresso_nasce_pendente');
    expect(erro(() => inserirIngresso(db, e, { checked_in: 1 }))).toContain('ingresso_nasce_pendente');
  });

  it('gatilho_lotacao_excedida', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 1 });
    expect(erro(() => inserirIngresso(db, e))).toBe('sem erro');
    expect(erro(() => inserirIngresso(db, e))).toContain('lotacao_excedida');
  });

  it('gatilho_transicoes_invalidas', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 20 });
    const up = (id: string, s: string) => db.prepare('UPDATE tickets SET status=? WHERE id=?').run(s, id);
    for (const para of ['confirmed', 'declined', 'cancelled']) expect(erro(() => up(inserirIngresso(db, e), para))).toBe('sem erro');
    const c = inserirIngresso(db, e);
    up(c, 'confirmed');
    expect(erro(() => up(c, 'refunded'))).toBe('sem erro');
    expect(erro(() => up(c, 'confirmed'))).toContain('transicao_de_status_invalida');
    const c2 = inserirIngresso(db, e);
    up(c2, 'confirmed');
    expect(erro(() => up(c2, 'pending'))).toContain('transicao_de_status_invalida');
    const x = inserirIngresso(db, e);
    up(x, 'cancelled');
    expect(erro(() => up(x, 'confirmed'))).toContain('transicao_de_status_invalida');
    expect(erro(() => up(inserirIngresso(db, e), 'refunded'))).toContain('transicao_de_status_invalida');
  });

  it('gatilho_checkin_so_de_0_para_1_em_confirmado', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    const p = inserirIngresso(db, e);
    expect(erro(() => db.prepare('UPDATE tickets SET checked_in=1 WHERE id=?').run(p))).toContain('checkin_invalido');
    db.prepare("UPDATE tickets SET status='confirmed' WHERE id=?").run(p);
    expect(erro(() => db.prepare('UPDATE tickets SET checked_in=1 WHERE id=?').run(p))).toBe('sem erro');
    expect(erro(() => db.prepare('UPDATE tickets SET checked_in=0 WHERE id=?').run(p))).toContain('checkin_invalido');
  });

  it('gatilho_imutaveis', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    const t = inserirIngresso(db, e);
    for (const [col, val] of [['price_paid_cents', 1], ['code', 'ZZZZZZZZ'], ['event_id', e], ['channel', 'vitrine'], ['buyer_email', 'q@w.com'], ['participant_id', 'usr_part']] as const) {
      const msg = erro(() => db.prepare(`UPDATE tickets SET ${col}=? WHERE id=?`).run(val, t));
      if (col === 'event_id') expect(msg).toBe('sem erro'); // mesmo valor: não é mudança
      else expect(msg, col).toContain('ingresso_imutavel');
    }
    expect(erro(() => db.prepare("UPDATE tickets SET status='confirmed' WHERE id=?").run(t))).toBe('sem erro');
    expect(erro(() => db.prepare('UPDATE tickets SET checked_in=1 WHERE id=?').run(t))).toBe('sem erro');
  });

  it('gatilho_lotacao_minima_em_events', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 3 });
    inserirIngresso(db, e);
    inserirIngresso(db, e);
    const up = (n: number) => db.prepare('UPDATE events SET capacity=? WHERE id=?').run(n, e);
    expect(erro(() => up(1))).toContain('lotacao_abaixo_das_ocupadas');
    expect(erro(() => up(2))).toBe('sem erro');
    expect(erro(() => up(5))).toBe('sem erro');
  });

  it('check_canal_e_participante', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    expect(erro(() => inserirIngresso(db, e, { channel: 'api', participant: 'usr_part' }))).toContain('CHECK constraint failed');
    expect(erro(() => inserirIngresso(db, e, { channel: 'vitrine', participant: null }))).toContain('CHECK constraint failed');
    expect(erro(() => inserirIngresso(db, e, { channel: 'vitrine', participant: 'usr_part' }))).toBe('sem erro');
  });

  it('codigo_unique_global', () => {
    const { db } = setupDb();
    const a = novoEvento(db);
    const b = novoEvento(db);
    inserirIngresso(db, a, { code: 'AAAAAAAA' });
    expect(erro(() => inserirIngresso(db, b, { code: 'AAAAAAAA' }))).toContain('UNIQUE constraint failed: tickets.code');
  });

  it('gatilhos_e_funcao_concordam_em_ocupadas_e_transicoes', () => {
    const { db } = setupDb();
    // Ocupa vaga: com lotação 1 cheia de um status, só os que ocupam bloqueiam nova inserção.
    for (const s of TODOS_STATUS_INGRESSO) {
      const alvo = novoEvento(db, { capacity: 1 });
      const id = inserirIngresso(db, alvo);
      if (s === 'refunded') db.prepare("UPDATE tickets SET status='confirmed' WHERE id=?").run(id);
      if (s !== 'pending') db.prepare('UPDATE tickets SET status=? WHERE id=?').run(s, id);
      const bloqueia = erro(() => inserirIngresso(db, alvo)).includes('lotacao_excedida');
      expect(bloqueia, s).toBe(STATUS_OCUPAM_VAGA.includes(s));
    }
    // Transições: todo par aceito pelo gatilho coincide com a tabela.
    for (const de of TODOS_STATUS_INGRESSO) {
      for (const para of TODOS_STATUS_INGRESSO) {
        const alvo = novoEvento(db, { capacity: 3 });
        const id = inserirIngresso(db, alvo);
        if (de === 'refunded') db.prepare("UPDATE tickets SET status='confirmed' WHERE id=?").run(id);
        if (de !== 'pending') db.prepare('UPDATE tickets SET status=? WHERE id=?').run(de, id);
        const aceito = erro(() => db.prepare('UPDATE tickets SET status=? WHERE id=?').run(para, id)) === 'sem erro';
        expect(aceito, `${de}->${para}`).toBe(de === para || transicaoPermitida(de, para));
      }
    }
  });

  it('pagamento_so_com_4_digitos', () => {
    const { db } = setupDb();
    const e = novoEvento(db);
    const t = inserirIngresso(db, e);
    expect(erro(() => db.prepare('INSERT INTO payments (ticket_id, card_last4) VALUES (?, ?)').run(t, '12a4'))).toContain('CHECK constraint failed');
    expect(erro(() => db.prepare('INSERT INTO payments (ticket_id, card_last4) VALUES (?, ?)').run(t, '0003'))).toBe('sem erro');
  });
});
