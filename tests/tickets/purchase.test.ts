import { describe, expect, it } from 'vitest';
import { buscarEventoPorId } from '../../src/events/repository.js';
import { validateRegistration } from '../../src/identity/users.js';
import { comprar } from '../../src/tickets/purchase.js';
import { vagasOcupadas } from '../../src/tickets/seats.js';
import { erro, inserirIngresso, novoEvento, setupDb } from './helpers.js';

const CARTAO = '4000000000000003';
const conta = (db: ReturnType<typeof setupDb>['db']) =>
  db.prepare('SELECT (SELECT count(*) FROM tickets) t, (SELECT count(*) FROM payments) p').get() as { t: number; p: number };

describe('compra', () => {
  it('comprar_cria_pendente_e_ocupa_vaga', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 2 });
    const r = comprar(db, e, { email: 'ana@example.com' }, CARTAO, 'api');
    expect(r.resultado).toBe('criado');
    if (r.resultado !== 'criado') return;
    expect(r.ingresso).toMatchObject({ status: 'pending', checkedIn: false, pricePaidCents: 10000, channel: 'api', participantId: null, buyerEmail: 'ana@example.com', eventId: e });
    expect(r.ingresso.code).toMatch(/^[A-Z0-9]{8}$/);
    expect(vagasOcupadas(db, e)).toBe(1);
    expect(db.prepare('SELECT card_last4 FROM payments WHERE ticket_id=?').get(r.ingresso.id)).toEqual({ card_last4: '0003' });
  });

  it('comprar_grava_so_final_do_cartao', () => {
    const { db } = setupDb();
    const e = novoEvento(db);
    comprar(db, e, { email: 'ana@example.com' }, CARTAO, 'api');
    for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]) {
      for (const row of db.prepare(`SELECT * FROM "${name}"`).all()) expect(JSON.stringify(row)).not.toContain(CARTAO);
    }
  });

  it('comprar_ordem_de_validacao', () => {
    const { db } = setupDb();
    const cheio = novoEvento(db, { capacity: 1 });
    comprar(db, cheio, { email: 'a@example.com' }, CARTAO, 'api');
    const rasc = novoEvento(db, { publicar: false });
    const canc = novoEvento(db, { capacity: 1 });
    comprar(db, canc, { email: 'a@example.com' }, CARTAO, 'api');
    db.prepare("UPDATE events SET status='cancelled', cancelled_at=? WHERE id=?").run('2099-01-01T00:00:00.000Z', canc);
    const ok = { email: 'ana@example.com' };
    expect(comprar(db, 'evt_zzzzzzzz', ok, '123', 'api').resultado).toBe('invalid_request');
    expect(comprar(db, cheio, { email: '' }, '123', 'api')).toEqual({ resultado: 'invalid_request', campos: ['email', 'cartao'] });
    expect(comprar(db, 'evt_zzzzzzzz', ok, CARTAO, 'api').resultado).toBe('event_not_available');
    expect(comprar(db, rasc, ok, CARTAO, 'api').resultado).toBe('event_not_available');
    expect(comprar(db, canc, ok, CARTAO, 'api').resultado).toBe('event_not_available');
    expect(comprar(db, cheio, ok, CARTAO, 'api').resultado).toBe('sold_out');
  });

  it('comprar_corpo_invalido_nao_toca_no_banco', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 3 });
    const antes = conta(db);
    for (const c of ['123', '400000000000000', '40000000000000031', '4000 0000 0000 0003', '400000000000000a', '', 4000000000000003, null, undefined, '4000000000000003\n']) {
      expect(comprar(db, e, { email: 'ok@example.com' }, c, 'api'), String(c)).toEqual({ resultado: 'invalid_request', campos: ['cartao'] });
    }
    for (const m of ['abc', 'a@b', 'a b@c.com', '', null, undefined, 5, 'a'.repeat(250) + '@b.com']) {
      expect(comprar(db, e, { email: m }, CARTAO, 'api'), String(m)).toEqual({ resultado: 'invalid_request', campos: ['email'] });
    }
    expect(conta(db)).toEqual(antes);
  });

  it('comprar_normaliza_email', () => {
    const { db } = setupDb();
    const e = novoEvento(db);
    const r = comprar(db, e, { email: '  ANA@Ex.COM ' }, CARTAO, 'api');
    expect(r.resultado === 'criado' && r.ingresso.buyerEmail).toBe('ana@ex.com');
  });

  it('email_do_comprador_concorda_com_cadastro_de_f02', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 20 });
    for (const email of ['abc', 'a@b', 'a b@c.com', 'ana@example.com', ' Ana@Example.COM ', '@x.com', 'a@@b.com']) {
      const f02 = validateRegistration({ name: 'Fulano', email, password: 'Senha-Forte-123' });
      const f02Aceita = !f02.errors.email;
      const f04Aceita = comprar(db, e, { email }, CARTAO, 'api').resultado === 'criado';
      expect(f04Aceita, email).toBe(f02Aceita);
    }
  });

  it('comprar_api_ignora_participante', () => {
    const { db } = setupDb();
    const e = novoEvento(db);
    const r = comprar(db, e, { email: 'a@example.com', participanteId: 'usr_part' }, CARTAO, 'api');
    expect(r.resultado === 'criado' && r.ingresso.participantId).toBeNull();
  });

  it('comprar_vitrine_vincula_participante_e_sem_participante_lanca_erro', () => {
    const { db } = setupDb();
    const e = novoEvento(db);
    const r = comprar(db, e, { email: 'a@example.com', participanteId: 'usr_part' }, CARTAO, 'vitrine');
    expect(r.resultado === 'criado' && r.ingresso.participantId).toBe('usr_part');
    const antes = conta(db);
    expect(() => comprar(db, e, { email: 'a@example.com' }, CARTAO, 'vitrine')).toThrow();
    expect(conta(db)).toEqual(antes);
  });

  it('comprar_grava_preco_vigente', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 3, priceCents: 10000 });
    const a = comprar(db, e, { email: 'a@example.com' }, CARTAO, 'api');
    db.prepare('UPDATE events SET price_cents=15000 WHERE id=?').run(e);
    const b = comprar(db, e, { email: 'b@example.com' }, CARTAO, 'api');
    if (a.resultado !== 'criado' || b.resultado !== 'criado') throw new Error('esperado criado');
    db.prepare("UPDATE tickets SET status='confirmed' WHERE id=?").run(a.ingresso.id);
    const precos = db.prepare('SELECT price_paid_cents p FROM tickets WHERE event_id=? ORDER BY rowid').all(e);
    expect(precos).toEqual([{ p: 10000 }, { p: 15000 }]);
    expect(buscarEventoPorId(db, e)!.priceCents).toBe(15000);
  });

  it('comprar_sold_out_nao_cria_ingresso', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 1 });
    comprar(db, e, { email: 'a@example.com' }, CARTAO, 'api');
    const antes = conta(db);
    expect(comprar(db, e, { email: 'b@example.com' }, CARTAO, 'api')).toEqual({ resultado: 'sold_out' });
    expect(conta(db)).toEqual(antes);
  });

  it('comprar_colisao_de_codigo_tenta_de_novo', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    inserirIngresso(db, e, { code: 'AAAAAAAA' });
    const codigos = ['AAAAAAAA', 'AAAAAAAA', 'BBBBBBBB'];
    const r = comprar(db, e, { email: 'a@example.com' }, CARTAO, 'api', { gerarCodigo: () => codigos.shift()! });
    expect(r.resultado === 'criado' && r.ingresso.code).toBe('BBBBBBBB');
    expect(conta(db)).toEqual({ t: 2, p: 1 });
  });

  it('comprar_colisao_5_vezes_lanca_e_desfaz', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    inserirIngresso(db, e, { code: 'AAAAAAAA' });
    const antes = conta(db);
    let chamadas = 0;
    const msg = erro(() => comprar(db, e, { email: 'a@example.com' }, CARTAO, 'api', { gerarCodigo: () => (chamadas++, 'AAAAAAAA') }));
    expect(msg).toBe('nao_foi_possivel_gerar_codigo_unico');
    expect(chamadas).toBe(5);
    expect(conta(db)).toEqual(antes);
    expect(vagasOcupadas(db, e)).toBe(1);
  });

  it('comprar_falha_de_gravacao_desfaz_tudo', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 3 });
    db.exec("CREATE TRIGGER trg_teste_falha BEFORE INSERT ON payments BEGIN SELECT RAISE(ABORT,'falha_simulada'); END");
    expect(erro(() => comprar(db, e, { email: 'a@example.com' }, CARTAO, 'api'))).toContain('falha_simulada');
    expect(conta(db)).toEqual({ t: 0, p: 0 });
    expect(vagasOcupadas(db, e)).toBe(0);
  });

  it('comprar_dentro_de_transacao_externa_nao_quebra', () => {
    const { db } = setupDb();
    const e = novoEvento(db, { capacity: 3 });
    db.transaction(() => {
      expect(comprar(db, e, { email: 'a@example.com' }, CARTAO, 'api').resultado).toBe('criado');
    })();
    expect(conta(db).t).toBe(1);
    expect(() =>
      db.transaction(() => {
        comprar(db, e, { email: 'b@example.com' }, CARTAO, 'api');
        throw new Error('falha do chamador');
      })(),
    ).toThrow('falha do chamador');
    expect(conta(db).t).toBe(1);
  });
});
