import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { openDb } from '../../src/db/index.js';
import { migrate } from '../../src/db/migrate.js';
import { seed } from '../../src/db/seed.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const FUT = new Date(Date.now() + 30 * 864e5 - 3 * 36e5).toISOString().slice(0, 16);
const valido = (over: Record<string, string> = {}) => ({ name: 'Jazz no Porão', startsAt: FUT, location: 'Rua das Flores, 10', capacity: '2', price: '100,00', ...over });

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-evhttp-'));
  dirs.push(dir);
  const db = openDb(path.join(dir, 't.db'));
  migrate(db);
  seed(db);
  const app = createApp({ config: loadConfig({}), db });
  const base = 'http://localhost:3001';
  const post = (p: string, data: Record<string, string>, cookie?: string, headers: Record<string, string> = {}) =>
    app.request(base + p, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}), ...headers },
      body: new URLSearchParams(data).toString(),
    });
  const get = (p: string, cookie?: string) => app.request(base + p, { headers: cookie ? { cookie } : {} });
  const login = async (email: string, password: string) =>
    ((await post('/login', { email, password })).headers.get('set-cookie') ?? '').split(';')[0]!;
  const A = await login('organizador.a@catraca.test', 'Organizador-A-1');
  const B = await login('organizador.b@catraca.test', 'Organizador-B-1');
  const P = await login('participante@catraca.test', 'Participante-1');
  const novo = async (cookie: string, over: Record<string, string> = {}) => {
    const r = await post('/organizer/events', valido(over), cookie);
    return { r, id: (r.headers.get('location') ?? '').replace('/organizer/events/', '') };
  };
  const count = () => (db.prepare('SELECT count(*) n FROM events').get() as { n: number }).n;
  return { app, db, get, post, A, B, P, novo, count };
}

describe('eventos via HTTP', () => {
  it('http_criar_valido_303_e_pagina_de_gestao', async () => {
    const { novo, get, A, db } = await setup();
    const { r, id } = await novo(A);
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toMatch(/^\/organizer\/events\/evt_[a-z0-9]{8}$/);
    const page = await (await get(`/organizer/events/${id}`, A)).text();
    for (const t of ['Jazz no Porão', 'Lotação: 2', 'Preço: R$ 100,00', 'Rascunho', 'Publicar', 'datetime="']) expect(page).toContain(t);
    expect(page).toMatch(/datetime="[^"]+-03:00"/);
    expect(db.prepare('SELECT organizer_id, price_cents, status FROM events WHERE id=?').get(id)).toEqual({ organizer_id: 'usr_orgA', price_cents: 10000, status: 'draft' });
    const lista = await (await get('/organizer/events', A)).text();
    expect(lista).toContain('Jazz no Porão');
    expect(lista).toContain(`href="/organizer/events/${id}"`);
  });

  it('lista vazia e formulário', async () => {
    const { get, A } = await setup();
    const l = await (await get('/organizer/events', A)).text();
    expect(l).toContain('Meus eventos');
    expect(l).toContain('href="/organizer/events/new"');
    expect(l).toContain('Você ainda não tem eventos');
    const f = await (await get('/organizer/events/new', A)).text();
    for (const n of ['name', 'startsAt', 'location', 'capacity', 'price']) expect(f).toContain(`name="${n}"`);
    expect(f).toContain('Criar evento');
  });

  it('http_campos_extras_ignorados', async () => {
    const { novo, db, A } = await setup();
    const { r, id } = await novo(A, { organizerId: 'usr_orgB', status: 'published', priceCents: '1', id: 'evt_forjado' });
    expect(r.status).toBe(303);
    expect(id).not.toBe('evt_forjado');
    expect(db.prepare('SELECT organizer_id, status, price_cents FROM events WHERE id=?').get(id)).toEqual({ organizer_id: 'usr_orgA', status: 'draft', price_cents: 10000 });
  });

  it('http_invalido_422_preserva_valores_e_nao_grava', async () => {
    const { novo, count, A } = await setup();
    const r = (await novo(A, { name: 'Evento Passado', startsAt: '2020-01-01T10:00', location: 'Local X', capacity: '0', price: '0' })).r;
    expect(r.status).toBe(422);
    expect(r.headers.get('location')).toBeNull();
    const body = await r.text();
    for (const t of ['Evento Passado', 'Local X', 'A data de início precisa estar no futuro', 'A lotação deve ser um número inteiro maior ou igual a 1', 'O preço deve ser maior que zero']) expect(body).toContain(t);
    expect(count()).toBe(0);
    const vazio = await (await novo(A, { name: '', startsAt: '', location: '', capacity: '', price: '' })).r.text();
    expect(vazio.match(/Campo obrigatório/g)).toHaveLength(5);
  });

  it('http_nome_com_html_e_escapado', async () => {
    const { novo, get, A } = await setup();
    const { id } = await novo(A, { name: '<script>alert(1)</script>' });
    for (const p of [`/organizer/events/${id}`, '/organizer/events']) {
      const t = await (await get(p, A)).text();
      expect(t).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      expect(t).not.toContain('<script>alert(1)</script>');
    }
  });

  it('http_lista_nao_mostra_evento_alheio_nem_com_parametro', async () => {
    const { novo, get, A, B } = await setup();
    const { id } = await novo(A, { name: 'Evento de A' });
    await novo(B, { name: 'Evento de B' });
    for (const q of ['', '?organizerId=usr_orgA', '?organizer=usr_orgA']) {
      const t = await (await get('/organizer/events' + q, B)).text();
      expect(t).toContain('Evento de B');
      expect(t).not.toContain('Evento de A');
      expect(t).not.toContain(id);
    }
    expect(await (await get('/organizer/events', A)).text()).not.toContain('Evento de B');
  });

  it('http_gestao_alheio_e_inexistente_respondem_igual', async () => {
    const { novo, get, A, B } = await setup();
    const { id } = await novo(A);
    const norm = async (r: Response) => ({ s: r.status, b: await r.text(), h: [...r.headers].filter(([k]) => k !== 'date') });
    const alheio = await norm(await get(`/organizer/events/${id}`, B));
    const inexistente = await norm(await get('/organizer/events/evt_zzzzzzzz', B));
    expect(alheio).toEqual(inexistente);
    expect(alheio.s).toBe(404);
    expect(alheio.b).toContain('Evento não encontrado');
    for (const t of ['Jazz', 'Lotação', 'R$ 100,00', 'Rascunho', 'Publicado']) expect(alheio.b).not.toContain(t);
  });

  it('http_gestao_ids_malformados_404', async () => {
    const { get, A } = await setup();
    for (const id of ['abc', 'evt_', '%zz']) {
      const r = await get(`/organizer/events/${id}`, A);
      expect([id, r.status]).toEqual([id, 404]);
      expect(await r.text()).toContain('Evento não encontrado');
    }
    // `%2e%2e` é colapsado para `..` pelo parser de URL antes do roteamento (nenhuma rota casa):
    // 404 sem dado de evento (a página padrão do Hono, não a de F02).
    const dots = await get('/organizer/events/%2e%2e', A);
    expect(dots.status).toBe(404);
    expect(await dots.text()).not.toContain('Lotação');
  });

  it('http_publicar_303_depois_409_ao_repetir', async () => {
    const { novo, get, post, A, db } = await setup();
    const { id } = await novo(A);
    const r1 = await post(`/organizer/events/${id}/publish`, {}, A);
    expect(r1.status).toBe(303);
    expect(r1.headers.get('location')).toBe(`/organizer/events/${id}`);
    const antes = db.prepare('SELECT status, published_at FROM events WHERE id=?').get(id);
    const page = await (await get(`/organizer/events/${id}`, A)).text();
    expect(page).toContain('Publicado');
    expect(page).not.toContain('Publicar');
    const r2 = await post(`/organizer/events/${id}/publish`, {}, A);
    expect(r2.status).toBe(409);
    const t = await r2.text();
    expect(t).toContain('Evento já publicado');
    expect(t).toContain('Publicado');
    expect(db.prepare('SELECT status, published_at FROM events WHERE id=?').get(id)).toEqual(antes);
  });

  it('publicações simultâneas: um 303 e nove 409', async () => {
    const { novo, post, A } = await setup();
    const { id } = await novo(A);
    const rs = await Promise.all(Array.from({ length: 10 }, () => post(`/organizer/events/${id}/publish`, {}, A)));
    expect(rs.map((r) => r.status).sort()).toEqual([303, ...Array(9).fill(409)]);
  });

  it('data passada na publicação 422 e cancelado 409', async () => {
    const { novo, post, get, A, db } = await setup();
    const e4 = (await novo(A)).id;
    db.prepare("UPDATE events SET starts_at='2020-01-01T00:00:00.000Z' WHERE id=?").run(e4);
    const r = await post(`/organizer/events/${e4}/publish`, {}, A);
    expect(r.status).toBe(422);
    expect(await r.text()).toContain('A data de início precisa estar no futuro');
    expect(db.prepare('SELECT status FROM events WHERE id=?').get(e4)).toEqual({ status: 'draft' });

    const e3 = (await novo(A)).id;
    await post(`/organizer/events/${e3}/publish`, {}, A);
    db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(e3);
    const page = await (await get(`/organizer/events/${e3}`, A)).text();
    expect(page).toContain('Cancelado');
    expect(page).not.toContain('Publicar');
    const rc = await post(`/organizer/events/${e3}/publish`, {}, A);
    expect(rc.status).toBe(409);
    expect(await rc.text()).toContain('Evento cancelado: não pode ser publicado');
    expect(db.prepare('SELECT status FROM events WHERE id=?').get(e3)).toEqual({ status: 'cancelled' });
  });

  it('http_publicar_alheio_404_e_nao_muda', async () => {
    const { novo, post, A, B, db } = await setup();
    const { id } = await novo(A);
    const r = await post(`/organizer/events/${id}/publish`, {}, B);
    expect(r.status).toBe(404);
    expect(db.prepare('SELECT status FROM events WHERE id=?').get(id)).toEqual({ status: 'draft' });
  });

  it('http_publicar_via_get_nao_publica', async () => {
    const { novo, get, A, db } = await setup();
    const { id } = await novo(A);
    await get(`/organizer/events/${id}/publish`, A);
    expect(db.prepare('SELECT status FROM events WHERE id=?').get(id)).toEqual({ status: 'draft' });
  });

  it('http_visitante_e_participante_nao_chegam', async () => {
    const { novo, get, post, A, P, count } = await setup();
    const { id } = await novo(A);
    const n = count();
    const chamadas = (cookie?: string) => [
      () => get('/organizer/events', cookie),
      () => get('/organizer/events/new', cookie),
      () => get(`/organizer/events/${id}`, cookie),
      () => post('/organizer/events', valido(), cookie),
      () => post(`/organizer/events/${id}/publish`, {}, cookie),
    ];
    for (const f of chamadas()) {
      const r = await f();
      expect(r.status).toBe(302);
      expect(r.headers.get('location')).toBe('/login');
      expect(await r.text()).not.toContain('Jazz');
    }
    for (const f of chamadas(P)) {
      const r = await f();
      expect(r.status).toBe(403);
      const t = await r.text();
      expect(t).toContain('Acesso restrito a organizadores');
      expect(t).not.toContain('Jazz');
    }
    expect(count()).toBe(n);
  });

  it('http_origin_cruzada_403_nao_cria', async () => {
    const { post, count, A } = await setup();
    const r = await post('/organizer/events', valido({ name: 'Evil' }), A, { origin: 'http://evil.example' });
    expect(r.status).toBe(403);
    expect(count()).toBe(0);
    expect((await post('/organizer/events', valido(), A, { origin: 'http://localhost:3001' })).status).toBe(303);
  });

  it('ids unicos sob concorrencia', async () => {
    const { novo, A, count } = await setup();
    const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => novo(A, { name: `Carga${i}` })));
    expect(new Set(rs.map((x) => x.id)).size).toBe(20);
    expect(count()).toBe(20);
  });
});
