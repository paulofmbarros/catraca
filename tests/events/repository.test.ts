import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDb } from '../../src/db/index.js';
import { migrate } from '../../src/db/migrate.js';
import { seed } from '../../src/db/seed.js';
import { buscarEventoPorId, criarEvento, gerarIdEvento, listarEventosDoOrganizador, publicarEvento } from '../../src/events/repository.js';
import { eventoVendavel, listarEventosVendaveis } from '../../src/events/vendavel.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-ev-'));
  dirs.push(dir);
  const db = openDb(path.join(dir, 't.db'));
  migrate(db);
  seed(db);
  return db;
}

const futuro = '2099-01-16T00:00:00.000Z';
const base = (over: Partial<Parameters<typeof criarEvento>[1]> = {}) => ({
  organizerId: 'usr_orgA', name: 'Jazz', startsAt: futuro, location: 'Rua', capacity: 2, priceCents: 10000, ...over,
});
const erro = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    return (e as Error).message;
  }
  return 'sem erro';
};

describe('repositório de eventos', () => {
  it('criar_grava_rascunho_com_dono_da_sessao', () => {
    const db = setup();
    const e = criarEvento(db, base());
    expect(e.status).toBe('draft');
    expect(e.organizerId).toBe('usr_orgA');
    expect(e.priceCents).toBe(10000);
    expect(e.id).toMatch(/^evt_[a-z0-9]{8}$/);
    expect(e.publishedAt).toBeNull();
    expect(buscarEventoPorId(db, e.id)).toEqual(e);
    expect(buscarEventoPorId(db, 'evt_zzzzzzzz')).toBeNull();
  });

  it('ids_unicos_em_criacao_repetida', () => {
    const db = setup();
    const ids = new Set<string>();
    for (let i = 0; i < 200; i++) ids.add(criarEvento(db, base({ name: `E${i}` })).id);
    expect(ids.size).toBe(200);
    expect(gerarIdEvento()).toMatch(/^evt_[a-z0-9]{8}$/);
  });

  it('colisao_de_id_tenta_de_novo', () => {
    const db = setup();
    const first = criarEvento(db, base());
    const seq = [first.id, first.id, 'evt_novoid01'];
    const e = criarEvento(db, base({ name: 'Outro' }), () => seq.shift()!);
    expect(e.id).toBe('evt_novoid01');
    const n = (db.prepare('SELECT count(*) n FROM events').get() as { n: number }).n;
    expect(() => criarEvento(db, base({ name: 'Falha' }), () => first.id)).toThrow();
    expect((db.prepare('SELECT count(*) n FROM events').get() as { n: number }).n).toBe(n);
  });

  it('eventoVendavel_so_publicado', () => {
    expect(eventoVendavel({ status: 'draft' })).toBe(false);
    expect(eventoVendavel({ status: 'published' })).toBe(true);
    expect(eventoVendavel({ status: 'cancelled' })).toBe(false);
  });

  it('listar_vendaveis_exclui_rascunho_e_cancelado', () => {
    const db = setup();
    const r = criarEvento(db, base({ name: 'Rascunho' }));
    const p2 = criarEvento(db, base({ name: 'Pub tarde', startsAt: '2099-03-01T00:00:00.000Z' }));
    const p1 = criarEvento(db, base({ name: 'Pub cedo', startsAt: '2099-02-01T00:00:00.000Z' }));
    const c = criarEvento(db, base({ name: 'Cancelado' }));
    for (const e of [p1, p2, c]) expect(publicarEvento(db, e.id).ok).toBe(true);
    db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(c.id);
    const lista = listarEventosVendaveis(db);
    expect(lista.map((e) => e.id)).toEqual([p1.id, p2.id]);
    expect(lista.some((e) => e.id === r.id)).toBe(false);
  });

  it('lista_do_organizador_so_do_dono', () => {
    const db = setup();
    const a1 = criarEvento(db, base({ name: 'A1' }));
    const b1 = criarEvento(db, base({ organizerId: 'usr_orgB', name: 'B1' }));
    const a2 = criarEvento(db, base({ name: 'A2' }));
    db.prepare('UPDATE events SET created_at=? WHERE id=?').run('2030-01-01T00:00:00.000Z', a1.id);
    db.prepare('UPDATE events SET created_at=? WHERE id=?').run('2030-01-02T00:00:00.000Z', a2.id);
    expect(listarEventosDoOrganizador(db, 'usr_orgA').map((e) => e.id)).toEqual([a2.id, a1.id]);
    expect(listarEventosDoOrganizador(db, 'usr_orgB').map((e) => e.id)).toEqual([b1.id]);
  });

  it('publicar_condicional_um_unico_vencedor', () => {
    const db = setup();
    const e = criarEvento(db, base());
    const rs = Array.from({ length: 10 }, () => publicarEvento(db, e.id));
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok && r.motivo === 'ja_publicado')).toHaveLength(9);
    const atual = buscarEventoPorId(db, e.id)!;
    expect(atual.status).toBe('published');
    expect(atual.publishedAt).not.toBeNull();
    expect(publicarEvento(db, 'evt_zzzzzzzz')).toEqual({ ok: false, motivo: 'nao_encontrado' });
  });

  it('publicar_recusa_cancelado_e_data_passada', () => {
    const db = setup();
    const passado = criarEvento(db, base());
    db.prepare("UPDATE events SET starts_at='2020-01-01T00:00:00.000Z' WHERE id=?").run(passado.id);
    expect(publicarEvento(db, passado.id)).toEqual({ ok: false, motivo: 'data_passada' });
    expect(buscarEventoPorId(db, passado.id)!.status).toBe('draft');

    const canc = criarEvento(db, base());
    publicarEvento(db, canc.id);
    db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(canc.id);
    expect(publicarEvento(db, canc.id)).toEqual({ ok: false, motivo: 'cancelado' });
    expect(buscarEventoPorId(db, canc.id)!.status).toBe('cancelled');
  });
});

describe('gatilhos e checks do esquema', () => {
  it('gatilho_recusa_published_para_draft_e_draft_para_cancelled', () => {
    const db = setup();
    const e = criarEvento(db, base());
    expect(erro(() => db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(e.id))).toContain('transicao_de_status_invalida');
    publicarEvento(db, e.id);
    expect(erro(() => db.prepare("UPDATE events SET status='draft' WHERE id=?").run(e.id))).toContain('transicao_de_status_invalida');
  });

  it('gatilho_aceita_published_para_cancelled_e_trava_o_terminal', () => {
    const db = setup();
    const e = criarEvento(db, base());
    publicarEvento(db, e.id);
    db.prepare("UPDATE events SET status='cancelled', cancelled_at=? WHERE id=?").run('2030-01-01T00:00:00.000Z', e.id);
    expect(erro(() => db.prepare("UPDATE events SET status='published' WHERE id=?").run(e.id))).toContain('transicao_de_status_invalida');
    expect(erro(() => db.prepare("UPDATE events SET status='draft' WHERE id=?").run(e.id))).toContain('transicao_de_status_invalida');
  });

  it('gatilho_dono_imutavel', () => {
    const db = setup();
    const e = criarEvento(db, base());
    expect(erro(() => db.prepare("UPDATE events SET organizer_id='usr_orgB' WHERE id=?").run(e.id))).toContain('dono_imutavel');
  });

  it('checks_do_esquema_recusam_lotacao_0_e_preco_0', () => {
    const db = setup();
    const e = criarEvento(db, base());
    expect(erro(() => db.prepare('UPDATE events SET capacity=0 WHERE id=?').run(e.id))).toContain('CHECK constraint');
    expect(erro(() => db.prepare('UPDATE events SET price_cents=0 WHERE id=?').run(e.id))).toContain('CHECK constraint');
    expect(
      erro(() =>
        db.prepare("INSERT INTO events (id,organizer_id,name,starts_at,location,capacity,price_cents) VALUES ('evt_abcd1234','usr_orgA','n','2099-01-01T00:00:00.000Z','l',0,100)").run(),
      ),
    ).toContain('CHECK constraint');
    expect(
      erro(() =>
        db.prepare("INSERT INTO events (id,organizer_id,name,starts_at,location,capacity,price_cents) VALUES ('xxx_abcd1234','usr_orgA','n','2099-01-01T00:00:00.000Z','l',1,100)").run(),
      ),
    ).toContain('CHECK constraint');
  });
});
