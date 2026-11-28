import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../src/app.js';
import { loadConfig } from '../../../src/config.js';
import { openDb } from '../../../src/db/index.js';
import { migrate } from '../../../src/db/migrate.js';
import { seed } from '../../../src/db/seed.js';
import { comprar } from '../../../src/tickets/purchase.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const iso = (dias: number) => new Date(Date.now() + dias * 864e5 - 3 * 36e5).toISOString().slice(0, 16);
const FUT = iso(30);
const FUT2 = iso(45);
const PAST = iso(-2);
const valido = (over: Record<string, string> = {}) => ({ name: 'Jazz no Porão', startsAt: FUT, location: 'Rua das Flores, 10', capacity: '2', price: '100,00', ...over });

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-edit-'));
  dirs.push(dir);
  const db = openDb(path.join(dir, 't.db'));
  migrate(db);
  seed(db);
  const app = createApp({ config: loadConfig({}), db });
  const base = 'http://localhost:3001';
  const post = (p: string, data: Record<string, string> | string, cookie?: string, headers: Record<string, string> = {}) =>
    app.request(base + p, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}), ...headers },
      body: typeof data === 'string' ? data : new URLSearchParams(data).toString(),
    });
  const get = (p: string, cookie?: string) => app.request(base + p, { headers: cookie ? { cookie } : {} });
  const login = async (email: string, password: string) => ((await post('/login', { email, password })).headers.get('set-cookie') ?? '').split(';')[0]!;
  const A = await login('organizador.a@catraca.test', 'Organizador-A-1');
  const B = await login('organizador.b@catraca.test', 'Organizador-B-1');
  const P = await login('participante@catraca.test', 'Participante-1');
  const r = await post('/organizer/events', valido(), A);
  const id = (r.headers.get('location') ?? '').replace('/organizer/events/', '');
  await post(`/organizer/events/${id}/publish`, {}, A);
  const row = (i = id) => db.prepare('SELECT name,starts_at,location,capacity,price_cents,status,organizer_id FROM events WHERE id=?').get(i);
  const edit = (data: Record<string, string> | string, cookie = A, i = id) => post(`/organizer/events/${i}/edit`, data, cookie);
  const compra = (n: number) => {
    for (let k = 0; k < n; k++) expect(comprar(db, id, { email: `c${k}@example.com` }, '4000000000000003', 'api').resultado).toBe('criado');
  };
  return { db, get, post, A, B, P, id, row, edit, compra };
}

describe('edição via HTTP', () => {
  it('http_edicao_valida_303_e_pagina_reflete', async () => {
    const { edit, get, A, id, row } = await setup();
    const r = await edit(valido({ name: 'Editado', startsAt: FUT2, location: 'Praça Nova, 7', capacity: '5', price: '150,50' }));
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe(`/organizer/events/${id}?edicao=ok`);
    expect(row()).toMatchObject({ name: 'Editado', location: 'Praça Nova, 7', capacity: 5, price_cents: 15050, status: 'published' });
    const ok = await (await get(`/organizer/events/${id}?edicao=ok`, A)).text();
    for (const t of ['Evento atualizado', 'Editado', 'Local: Praça Nova, 7', 'Lotação: 5', 'Preço: R$ 150,50', 'Publicado']) expect(ok).toContain(t);
    const sem = await (await get(`/organizer/events/${id}`, A)).text();
    expect(sem).not.toContain('Evento atualizado');
    expect(sem).toContain('Lotação: 5');
    expect((await edit(valido({ name: 'Editado', startsAt: FUT2, location: 'Praça Nova, 7', capacity: '5', price: '99.9' }))).status).toBe(303);
    expect((row() as { price_cents: number }).price_cents).toBe(9990);
  });

  it('secao_rascunho_e_publicado_mostram_formulario_preenchido', async () => {
    const { get, post, A, id } = await setup();
    const pub = await (await get(`/organizer/events/${id}`, A)).text();
    for (const t of ['Editar evento', 'Salvar alterações', `action="/organizer/events/${id}/edit"`, 'value="100,00"', 'value="2"', `value="${FUT}"`, 'value="Rua das Flores, 10"', 'id="edit-name"']) expect(pub).toContain(t);
    expect(pub).not.toContain('Evento atualizado');
    const r = await post('/organizer/events', valido({ price: '50,5', capacity: '3' }), A);
    const d = (r.headers.get('location') ?? '').replace('/organizer/events/', '');
    const rasc = await (await get(`/organizer/events/${d}`, A)).text();
    expect(rasc).toContain('value="50,50"');
    expect(rasc).toContain('Rascunho');
    expect(rasc).toContain('Publicar');
    expect(rasc).not.toContain('Seção indisponível');
  });

  it('http_validacao_422_preserva_valores_e_nao_grava', async () => {
    const { edit, row } = await setup();
    const antes = row();
    const r = await edit({ name: '', startsAt: FUT, location: '', capacity: '0', price: '0' });
    expect(r.status).toBe(422);
    const t = await r.text();
    expect(t.match(/Campo obrigatório/g)?.length).toBeGreaterThanOrEqual(2);
    expect(t).toContain('A lotação deve ser um número inteiro maior ou igual a 1');
    expect(t).toContain('O preço deve ser maior que zero');
    expect(t).toContain('value="0"');
    expect(row()).toEqual(antes);
  });

  it('http_data_passada_rejeitada e data já vencida exige nova data', async () => {
    const { edit, row, db, id } = await setup();
    const antes = row();
    const r = await edit(valido({ name: 'Novo', startsAt: PAST }));
    expect(r.status).toBe(422);
    const t = await r.text();
    expect(t).toContain('A data de início precisa estar no futuro');
    expect(t).toContain(`value="${PAST}"`);
    expect(row()).toEqual(antes);
    expect((await edit(valido({ startsAt: '2099-02-30T10:00' }))).status).toBe(422);
    db.prepare('UPDATE events SET starts_at=? WHERE id=?').run(new Date(Date.now() - 864e5).toISOString(), id);
    expect((await edit(valido({ name: 'Novo' }))).status).toBe(303);
  });

  it('http_lotacao_abaixo_das_ocupadas_mensagem_exata', async () => {
    const { edit, row, compra } = await setup();
    compra(2);
    const antes = row();
    const r = await edit(valido({ name: 'Outro nome', capacity: '1', price: '150,00' }));
    expect(r.status).toBe(422);
    expect(await r.text()).toContain('A lotação não pode ser menor que as vagas ocupadas (2)');
    expect(row()).toEqual(antes);
    expect((await edit(valido({ capacity: '2' }))).status).toBe(303);
  });

  it('http_cancelado_403_e_mensagem', async () => {
    const { edit, row, db, id, get, A, B } = await setup();
    db.prepare("UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(id);
    const antes = row();
    const r = await edit(valido({ name: 'Invasor' }));
    expect(r.status).toBe(403);
    expect(await r.text()).toContain('Evento cancelado: não pode ser editado');
    expect(row()).toEqual(antes);
    const pg = await (await get(`/organizer/events/${id}`, A)).text();
    expect(pg).toContain('Evento cancelado: não pode ser editado');
    expect(pg).not.toContain('/edit');
    expect((await edit(valido(), B)).status).toBe(404);
  });

  it('http_outro_organizador_404_igual_ao_inexistente, participante 403, visitante 302', async () => {
    const { edit, row, get, post, B, P, id } = await setup();
    const antes = row();
    const rb = await edit(valido({ name: 'Hack' }), B);
    const ri = await edit(valido(), B, 'evt_zzzzzzzz');
    expect(rb.status).toBe(404);
    const tb = await rb.text();
    expect(tb).toBe(await ri.text());
    expect(tb).not.toContain('Jazz');
    expect((await get(`/organizer/events/${id}`, B)).status).toBe(404);
    const rp = await edit(valido(), P);
    expect(rp.status).toBe(403);
    expect(await rp.text()).toContain('Acesso restrito a organizadores');
    const rv = await post(`/organizer/events/${id}/edit`, { name: 'x' });
    expect(rv.status).toBe(302);
    expect(rv.headers.get('location')).toMatch(/\/login$/);
    expect(row()).toEqual(antes);
  });

  it('http_campos_extras_ignorados', async () => {
    const { edit, row } = await setup();
    const r = await edit(valido({ status: 'cancelled', organizerId: 'usr_orgB', id: 'evt_hacked', priceCents: '1', pricePaidCents: '1' }));
    expect(r.status).toBe(303);
    expect(row()).toMatchObject({ status: 'published', organizer_id: 'usr_orgA', price_cents: 10000 });
  });

  it('http_corpo_vazio_422_nunca_500', async () => {
    const { edit, post, id, row, A } = await setup();
    const antes = row();
    const r = await edit('');
    expect(r.status).toBe(422);
    expect((await r.text()).match(/Campo obrigatório/g)?.length).toBe(5);
    for (const body of ['{"name":"x"}', '{ruim']) {
      const j = await post(`/organizer/events/${id}/edit`, body, A, { 'content-type': 'application/json' });
      expect(j.status).toBe(422);
    }
    expect(row()).toEqual(antes);
  });

  it('secao_escapa_html_no_valor', async () => {
    const { edit, get, A, id } = await setup();
    expect((await edit(valido({ name: '<script>alert(1)</script>', location: '"><img src=x onerror=alert(1)>' }))).status).toBe(303);
    const t = await (await get(`/organizer/events/${id}`, A)).text();
    expect(t).not.toContain('<script>alert(1)</script>');
    expect(t).not.toContain('<img src=x onerror');
    expect(t).toContain('&lt;script&gt;');
  });

  it('origem cruzada recusada', async () => {
    const { post, A, id, row } = await setup();
    const antes = row();
    const r = await post(`/organizer/events/${id}/edit`, valido({ name: 'Hack' }), A, { origin: 'http://evil.example' });
    expect(r.status).toBe(403);
    expect(row()).toEqual(antes);
    expect((await post(`/organizer/events/${id}/edit`, valido(), A, { origin: 'http://localhost:3001' })).status).toBe(303);
  });

  it('preco_so_vale_para_compras_seguintes', async () => {
    const { edit, db, id, compra } = await setup();
    compra(1);
    await edit(valido({ capacity: '3', price: '150,00' }));
    expect(comprar(db, id, { email: 'b@example.com' }, '4000000000000003', 'api').resultado).toBe('criado');
    const p = db.prepare('SELECT price_paid_cents p FROM tickets WHERE event_id=? ORDER BY rowid').all(id);
    expect(p).toEqual([{ p: 10000 }, { p: 15000 }]);
  });
});
