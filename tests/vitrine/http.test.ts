import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { openDb } from '../../src/db/index.js';
import { migrate } from '../../src/db/migrate.js';
import { seed } from '../../src/db/seed.js';
import { criarEvento, publicarEvento } from '../../src/events/repository.js';
import { transicionarIngresso } from '../../src/tickets/transitions.js';
import { vagasOcupadas } from '../../src/tickets/seats.js';
import { comprar } from '../../src/tickets/purchase.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const base = 'http://localhost:3001';
const txt = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-vit-'));
  dirs.push(dir);
  const db = openDb(path.join(dir, 't.db'));
  migrate(db);
  seed(db);
  const app = createApp({ config: loadConfig({}), db });
  const req = (method: string, p: string, data?: Record<string, string> | string, cookie?: string) =>
    app.request(base + p, {
      method,
      headers: { ...(data !== undefined ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...(cookie ? { cookie } : {}) },
      body: data === undefined ? undefined : typeof data === 'string' ? data : new URLSearchParams(data).toString(),
    });
  const get = (p: string, cookie?: string) => req('GET', p, undefined, cookie);
  const post = (p: string, data: Record<string, string> | string, cookie?: string) => req('POST', p, data, cookie);
  const login = async (email: string, password: string) =>
    ((await post('/login', { email, password })).headers.get('set-cookie') ?? '').split(';')[0]!;
  const A = await login('organizador.a@catraca.test', 'Organizador-A-1');
  const P = await login('participante@catraca.test', 'Participante-1');
  let n = 0;
  const novoPart = async () => {
    n++;
    const r = await post('/register', { name: `Part ${n}`, email: `v${n}@example.com`, password: 'Senha-Forte-1' });
    return (r.headers.get('set-cookie') ?? '').split(';')[0]!;
  };
  const evento = (over: { name?: string; capacity?: number; priceCents?: number; location?: string; startsAt?: string; pub?: boolean } = {}) => {
    const e = criarEvento(db, {
      organizerId: 'usr_orgA',
      name: over.name ?? 'Jazz no Porão',
      startsAt: over.startsAt ?? '2099-01-15T21:00:00.000Z',
      location: over.location ?? 'Rua das Flores',
      capacity: over.capacity ?? 2,
      priceCents: over.priceCents ?? 10000,
    });
    if (over.pub !== false) publicarEvento(db, e.id);
    return e.id;
  };
  const cancelar = (id: string) => db.prepare("UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(id);
  const tickets = (id: string) => (db.prepare('SELECT count(*) n FROM tickets WHERE event_id=?').get(id) as { n: number }).n;
  return { app, db, get, post, A, P, novoPart, evento, cancelar, tickets };
}
const OK = '4000000000000001';

describe('vitrine', () => {
  it('vitrine_visitante_lista_so_publicados', async () => {
    const { get, evento, cancelar } = await setup();
    const pub = evento({ name: 'Publicado X' });
    evento({ name: 'Rascunho X', pub: false });
    cancelar(evento({ name: 'Cancelado X' }));
    const r = await get('/');
    expect(r.status).toBe(200);
    const html = await r.text();
    const t = txt(html);
    expect(t).toContain('Publicado X');
    expect(t).not.toContain('Rascunho X');
    expect(t).not.toContain('Cancelado X');
    for (const s of ['Local: Rua das Flores', 'Preço: R$ 100,00', 'Vagas disponíveis: 2', '15/01/2099 18:00']) expect(t).toContain(s);
    expect(html).toContain(`href="/events/${pub}"`);
    expect(t).not.toContain('Sair');
    expect(r.headers.get('cache-control')).toContain('no-store');
  });

  it('vitrine_ordem_e_vazia', async () => {
    const { get, evento } = await setup();
    expect(txt(await (await get('/')).text())).toContain('Nenhum evento à venda no momento');
    const tarde = evento({ name: 'Tarde', startsAt: '2099-03-01T00:00:00.000Z' });
    const cedo = evento({ name: 'Cedo', startsAt: '2099-02-01T00:00:00.000Z' });
    const html = await (await get('/')).text();
    expect(html.indexOf(`/events/${cedo}`)).toBeLessThan(html.indexOf(`/events/${tarde}`));
  });

  it('vitrine_vagas_atualizam_a_cada_carregamento', async () => {
    const { get, post, P, evento } = await setup();
    const id = evento();
    expect(txt(await (await get('/')).text())).toContain('Vagas disponíveis: 2');
    await post(`/events/${id}/purchase`, { cardNumber: OK }, P);
    expect(txt(await (await get('/')).text())).toContain('Vagas disponíveis: 1');
  });

  it('vitrine_esgotado_no_lugar_da_compra', async () => {
    const { get, evento, db } = await setup();
    const id = evento({ capacity: 1 });
    comprar(db, id, { email: 'a@b.com' }, OK, 'api');
    const t = txt(await (await get('/')).text());
    expect(t).toContain('Ingressos esgotados');
    expect(t).not.toContain('Vagas disponíveis');
    const pag = await (await get(`/events/${id}`)).text();
    expect(pag).toContain('Ingressos esgotados');
    expect(pag).not.toContain('cardNumber');
    expect(pag).not.toContain('Comprar ingresso');
  });

  it('evento_pagina_200_para_vendavel_e_404_indisponivel', async () => {
    const { get, evento, cancelar } = await setup();
    const pub = evento();
    const rasc = evento({ pub: false });
    const canc = evento();
    cancelar(canc);
    expect((await get(`/events/${pub}`)).status).toBe(200);
    const corpos: string[] = [];
    for (const id of [rasc, canc, 'evt_zzzzzzzz']) {
      const r = await get(`/events/${id}`);
      expect(r.status).toBe(404);
      const b = await r.text();
      expect(b).toContain('Evento indisponível');
      corpos.push(b);
    }
    expect(new Set(corpos).size).toBe(1);
  });

  it('evento_formulario_por_papel', async () => {
    const { get, evento, A, P } = await setup();
    const id = evento();
    for (const c of [undefined, P]) {
      const h = await (await get(`/events/${id}`, c)).text();
      expect(h).toContain('name="cardNumber"');
      expect(h).toContain('Comprar ingresso');
    }
    const h = await (await get(`/events/${id}`, A)).text();
    expect(h).toContain('Contas de organizador não compram ingressos');
    expect(h).not.toContain('cardNumber');
  });

  it('inicio_provisorio_removido', async () => {
    const { get } = await setup();
    const h = await (await get('/')).text();
    expect(h).toContain('<h1>Eventos</h1>');
    expect(h).not.toContain('Ingressos para eventos pequenos');
  });
});

describe('compra', () => {
  it('compra_visitante_302_login_sem_criar / organizador_403 / sessao_invalida', async () => {
    const { post, evento, A, tickets } = await setup();
    const id = evento();
    const v = await post(`/events/${id}/purchase`, { cardNumber: OK });
    expect(v.status).toBe(302);
    expect(v.headers.get('location')).toBe('/login');
    expect((await post(`/events/${id}/purchase`, { cardNumber: OK }, A)).status).toBe(403);
    const s = await post(`/events/${id}/purchase`, { cardNumber: OK }, 'catraca_session=lixo');
    expect(s.status).toBe(302);
    expect(tickets(id)).toBe(0);
  });

  it('compra_valida_303_tickets_pendente', async () => {
    const { post, evento, P, db } = await setup();
    const id = evento();
    const r = await post(`/events/${id}/purchase`, { cardNumber: OK }, P);
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe('/tickets');
    const t = db.prepare('SELECT * FROM tickets WHERE event_id=?').get(id) as Record<string, unknown>;
    expect(t).toMatchObject({ status: 'pending', channel: 'vitrine', participant_id: 'usr_part', buyer_email: 'participante@catraca.test', price_paid_cents: 10000 });
    expect(db.prepare('SELECT card_last4 FROM payments WHERE ticket_id=?').get(t.id)).toEqual({ card_last4: '0001' });
  });

  it('compra_ignora_campos_extras', async () => {
    const { post, evento, P, db } = await setup();
    const id = evento();
    const r = await post(`/events/${id}/purchase`, { cardNumber: OK, priceCents: '1', price: '0,01', buyerEmail: 'h@x.com', participantId: 'usr_orgA', status: 'confirmed', channel: 'api' }, P);
    expect(r.status).toBe(303);
    expect(db.prepare('SELECT status,channel,participant_id,buyer_email,price_paid_cents FROM tickets WHERE event_id=?').all(id)).toEqual([
      { status: 'pending', channel: 'vitrine', participant_id: 'usr_part', buyer_email: 'participante@catraca.test', price_paid_cents: 10000 },
    ]);
  });

  it('compra_cartao_invalido_422', async () => {
    const { post, evento, P, tickets } = await setup();
    const id = evento();
    for (const v of ['400000000000000', '40000000000000011', '', 'abcdefghijklmnop', '4000 0000 0000 0001']) {
      const r = await post(`/events/${id}/purchase`, { cardNumber: v }, P);
      expect(r.status).toBe(422);
      const b = await r.text();
      expect(b).toContain('Número de cartão inválido');
      expect(b).toContain('role="alert"');
      if (v.length >= 15 && /^\d+$/.test(v)) expect(b).not.toContain(v);
    }
    expect((await post(`/events/${id}/purchase`, {}, P)).status).toBe(422);
    expect(tickets(id)).toBe(0);
    // campo repetido: nunca 500
    const dup = await post(`/events/${id}/purchase`, `cardNumber=123&cardNumber=${OK}`, P);
    expect([303, 422]).toContain(dup.status);
  });

  it('compra_esgotado_409', async () => {
    const { post, evento, P, db, tickets } = await setup();
    const id = evento({ capacity: 1 });
    comprar(db, id, { email: 'a@b.com' }, OK, 'api');
    const r = await post(`/events/${id}/purchase`, { cardNumber: OK }, P);
    expect(r.status).toBe(409);
    const b = await r.text();
    expect(b).toContain('Ingressos esgotados');
    expect(b).not.toContain('cardNumber');
    expect(tickets(id)).toBe(1);
  });

  it('compra_evento_indisponivel_404 e ordem de validacao', async () => {
    const { post, get, evento, cancelar, P, tickets } = await setup();
    const rasc = evento({ pub: false });
    const canc = evento();
    cancelar(canc);
    for (const id of [rasc, canc, 'evt_zzzzzzzz']) {
      const r = await post(`/events/${id}/purchase`, { cardNumber: OK }, P);
      expect(r.status).toBe(404);
      expect(await r.text()).toContain('Evento indisponível');
    }
    const corrida = evento();
    expect((await get(`/events/${corrida}`, P)).status).toBe(200);
    cancelar(corrida);
    expect((await post(`/events/${corrida}/purchase`, { cardNumber: OK }, P)).status).toBe(404);
    expect(tickets(corrida) + tickets(rasc) + tickets(canc)).toBe(0);
    const inv = await post(`/events/${rasc}/purchase`, { cardNumber: '123' }, P);
    expect(inv.status).toBe(422);
    expect(await inv.text()).toContain('Número de cartão inválido');
  });

  it('compra_erro_interno_500', async () => {
    const { post, evento, P, db } = await setup();
    const id = evento();
    db.exec('DROP TABLE payments');
    const r = await post(`/events/${id}/purchase`, { cardNumber: OK }, P);
    expect(r.status).toBe(500);
    const b = await r.text();
    expect(b).toContain('Não foi possível concluir a compra');
    expect(b).not.toMatch(/SQLITE|no such table|at .*\.ts/);
  });

  it('compra_nao_loga_nem_ecoa_cartao', async () => {
    const { post, evento, P } = await setup();
    const id = evento();
    const spies = (['log', 'info', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const r = await post(`/events/${id}/purchase`, { cardNumber: OK }, P);
    const body = await r.text();
    const bad = await (await post(`/events/${id}/purchase`, { cardNumber: '1234567890123456789' }, P)).text();
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toContain(OK);
    spies.forEach((s) => s.mockRestore());
    expect(body + r.headers.get('location')).not.toContain(OK);
    expect(bad).not.toContain('1234567890123456789');
  });

  it('compras_simultaneas_ultima_vaga', async () => {
    const { post, evento, novoPart, db } = await setup();
    const id = evento({ capacity: 3 });
    const jars: string[] = [];
    for (let i = 0; i < 20; i++) jars.push(await novoPart());
    const rs = await Promise.all(jars.map((c) => post(`/events/${id}/purchase`, { cardNumber: OK }, c)));
    const cods = rs.map((r) => r.status).sort();
    expect(cods.filter((s) => s === 303)).toHaveLength(3);
    expect(cods.filter((s) => s === 409)).toHaveLength(17);
    expect(vagasOcupadas(db, id)).toBe(3);
  });
});

describe('meus ingressos', () => {
  it('tickets_visitante_302_organizador_403', async () => {
    const { get, A } = await setup();
    const v = await get('/tickets');
    expect(v.status).toBe(302);
    expect(v.headers.get('location')).toBe('/login');
    expect((await get('/tickets', A)).status).toBe(403);
  });

  it('tickets_estado_vazio', async () => {
    const { get, novoPart } = await setup();
    const r = await get('/tickets', await novoPart());
    expect(txt(await r.text())).toContain('Você ainda não comprou ingressos');
    expect(r.headers.get('cache-control')).toContain('no-store');
  });

  it('tickets_lista_status_ordem_e_reflete_o_banco', async () => {
    const { get, evento, P, db } = await setup();
    const id = evento({ name: 'Evento Lista', capacity: 10 });
    const ing = [1, 2, 3, 4, 5].map((i) => {
      const r = comprar(db, id, { email: 'participante@catraca.test', participanteId: 'usr_part' }, OK, 'vitrine', { agora: () => new Date(Date.now() + i * 1000) });
      if (r.resultado !== 'criado') throw new Error('x');
      return r.ingresso;
    });
    let t = txt(await (await get('/tickets', P)).text());
    expect(t).toContain('Status: pendente');
    transicionarIngresso(db, ing[1]!.id, 'pending', 'confirmed');
    transicionarIngresso(db, ing[2]!.id, 'pending', 'declined');
    transicionarIngresso(db, ing[3]!.id, 'pending', 'cancelled');
    transicionarIngresso(db, ing[4]!.id, 'pending', 'confirmed');
    transicionarIngresso(db, ing[4]!.id, 'confirmed', 'refunded');
    t = txt(await (await get('/tickets', P)).text());
    const rot = ['pendente', 'confirmado', 'recusado', 'cancelado', 'estornado'];
    ing.forEach((x, i) => expect(t).toMatch(new RegExp(`Evento: Evento Lista .{0,40}Status: ${rot[i]} Código: ${x.code}`)));
    const ordem = [...t.matchAll(/Código: ([A-Z0-9]{8})/g)].map((m) => m[1]);
    expect(ordem).toEqual(ing.map((x) => x.code).reverse());
  });

  it('tickets_so_do_participante_e_so_vitrine', async () => {
    const { get, post, evento, P, novoPart, db } = await setup();
    const id = evento({ capacity: 5 });
    const N = await novoPart();
    await post(`/events/${id}/purchase`, { cardNumber: OK }, P);
    await post(`/events/${id}/purchase`, { cardNumber: OK }, N);
    comprar(db, id, { email: 'participante@catraca.test' }, OK, 'api');
    const cp = (db.prepare("SELECT code FROM tickets WHERE participant_id='usr_part'").get() as { code: string }).code;
    const cn = (db.prepare("SELECT code FROM tickets WHERE participant_id<>'usr_part' AND participant_id IS NOT NULL").get() as { code: string }).code;
    const tp = txt(await (await get('/tickets', P)).text());
    expect(tp).toContain(cp);
    expect(tp).not.toContain(cn);
    expect(tp.match(/Código:/g)).toHaveLength(1);
    const tn = txt(await (await get('/tickets?participantId=usr_part', N)).text());
    expect(tn).toContain(cn);
    expect(tn).not.toContain(cp);
  });
});
