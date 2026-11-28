import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { setupDb, novoEvento, inserirIngresso } from '../tickets/helpers.js';

const KEY = 'catraca-partner-dev-key';
const OK = { buyerEmail: 'ana@example.com', cardNumber: '4000000000000003' };

function setup() {
  const { db, dbPath } = setupDb();
  const app = createApp({ config: loadConfig({}), db });
  const req = (path: string, init: RequestInit = {}, key: string | null = KEY) =>
    app.request('http://localhost:3001' + path, { ...init, headers: { ...(key !== null ? { 'x-api-key': key } : {}), ...(init.headers as Record<string, string>) } });
  const post = (id: string, body: unknown, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
    req(`/api/partner/events/${id}/purchases`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const n = (id: string) => (db.prepare('SELECT count(*) n FROM tickets WHERE event_id=?').get(id) as { n: number }).n;
  const lista = async () => (await (await req('/api/partner/events')).json()) as Array<Record<string, unknown>>;
  return { db, dbPath, app, req, post, n, lista };
}

describe('API de parceiros via HTTP', () => {
  it('sem_chave_401_nas_tres_rotas', async () => {
    const { req } = setup();
    for (const k of [null, '', 'errada', KEY.toUpperCase()]) {
      for (const [p, m] of [['/api/partner/events', 'GET'], ['/api/partner/events/evt_x/purchases', 'POST'], ['/api/partner/tickets/tkt_x', 'GET']] as const) {
        const r = await req(p, { method: m, headers: { 'content-type': 'application/json' }, body: m === 'POST' ? '{' : undefined }, k);
        expect(r.status).toBe(401);
        expect(await r.json()).toEqual({ error: 'unauthorized' });
        expect(r.headers.get('content-type')).toMatch(/^application\/json/);
      }
    }
  });

  it('401_vence_422_e_404', async () => {
    const { req } = setup();
    const r = await req('/api/partner/events/evt_zzzzzzzz/purchases', { method: 'POST', body: '{' }, null);
    expect(r.status).toBe(401);
  });

  it('lista_so_vendaveis', async () => {
    const { db, lista } = setup();
    const pub = novoEvento(db);
    const rasc = novoEvento(db, { publicar: false });
    const canc = novoEvento(db);
    db.prepare("UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(canc);
    const l = await lista();
    expect(l.filter((x) => x.id === pub)).toHaveLength(1);
    expect(l.some((x) => x.id === rasc || x.id === canc)).toBe(false);
    for (const x of l) expect(Object.keys(x).sort()).toEqual(['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
    expect(l.find((x) => x.id === pub)!.startsAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
  });

  it('lista_available_seats_cai_apos_compra', async () => {
    const { db, post, lista } = setup();
    const e = novoEvento(db, { capacity: 3 });
    expect((await lista()).find((x) => x.id === e)!.availableSeats).toBe(3);
    await post(e, OK);
    expect((await lista()).find((x) => x.id === e)!.availableSeats).toBe(2);
  });

  it('compra_202_pending', async () => {
    const { db, post } = setup();
    const e = novoEvento(db);
    const t0 = Date.now();
    const r = await post(e, { buyerEmail: 'Ana@Example.com', cardNumber: '4000000000000003' });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(r.status).toBe(202);
    expect(r.headers.get('content-type')).toMatch(/^application\/json/);
    const b = (await r.json()) as Record<string, string>;
    expect(Object.keys(b).sort()).toEqual(['code', 'status', 'ticketId']);
    expect(b.status).toBe('pending');
    expect(b.ticketId).toMatch(/^tkt_[a-z0-9]{8}$/);
    expect(b.code).toMatch(/^[A-Z0-9]{8}$/);
    expect(db.prepare('SELECT status, channel, participant_id, buyer_email, price_paid_cents FROM tickets WHERE id=?').get(b.ticketId)).toEqual({
      status: 'pending', channel: 'api', participant_id: null, buyer_email: 'ana@example.com', price_paid_cents: 10000,
    });
    expect(db.prepare('SELECT card_last4 FROM payments WHERE ticket_id=?').get(b.ticketId)).toEqual({ card_last4: '0003' });
  });

  it('compra_422_casos', async () => {
    const { db, post, n } = setup();
    const e = novoEvento(db);
    const cartoes = ['123', '400000000000000', '40000000000000031', '4000 0000 0000 0003', '4000-0000-0000-0003', '400000000000000a', '', 4000000000000003, null];
    const corpos: unknown[] = cartoes.map((c) => ({ buyerEmail: 'a@example.com', cardNumber: c }));
    corpos.push({ buyerEmail: 'a@example.com' }, { cardNumber: OK.cardNumber });
    for (const em of ['', 'abc', 'a@b', 'a b@c.com', 123, ['a@b.com'], 'a'.repeat(300) + '@example.com']) corpos.push({ buyerEmail: em, cardNumber: OK.cardNumber });
    corpos.push({}, '', '{', 'null', '[]', '"texto"', '42', JSON.stringify({ ...OK, x: 'y'.repeat(20000) }));
    for (const c of corpos) {
      const r = await post(e, typeof c === 'string' ? c : JSON.stringify(c));
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: 'invalid_request' });
    }
    expect(n(e)).toBe(0);
  });

  it('ordem_422_404_409', async () => {
    const { db, post } = setup();
    const cheio = novoEvento(db, { capacity: 1 });
    await post(cheio, OK);
    const rasc = novoEvento(db, { publicar: false });
    const canc = novoEvento(db, { capacity: 1 });
    await post(canc, OK);
    db.prepare("UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(canc);
    const bad = { buyerEmail: 'x@y.com', cardNumber: '123' };
    for (const id of ['evt_zzzzzzzz', rasc, canc, cheio]) expect((await post(id, bad)).status).toBe(422);
    for (const id of ['evt_zzzzzzzz', rasc, canc, 'abc', 'evt_', "evt_x%27--"]) {
      const r = await post(id, OK);
      expect(r.status).toBe(404);
      expect(await r.json()).toEqual({ error: 'event_not_available' });
    }
    const r = await post(cheio, OK);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: 'sold_out' });
  });

  it('compra_409_sold_out_e_nao_cria', async () => {
    const { db, post, n } = setup();
    const e = novoEvento(db, { capacity: 1 });
    expect((await post(e, OK)).status).toBe(202);
    expect((await post(e, OK)).status).toBe(409);
    expect(n(e)).toBe(1);
  });

  it('campos_extras_e_content_type_tolerante', async () => {
    const { db, post } = setup();
    const e = novoEvento(db, { capacity: 5 });
    const r = await post(e, { ...OK, status: 'confirmed', priceCents: 1, eventId: 'evt_outro', channel: 'vitrine', checkedIn: true });
    expect(r.status).toBe(202);
    const id = ((await r.json()) as { ticketId: string }).ticketId;
    expect(db.prepare('SELECT status, checked_in, price_paid_cents, channel, event_id FROM tickets WHERE id=?').get(id)).toEqual({ status: 'pending', checked_in: 0, price_paid_cents: 10000, channel: 'api', event_id: e });
    expect((await post(e, OK, { 'content-type': 'application/json; charset=utf-8' })).status).toBe(202);
    expect((await post(e, JSON.stringify(OK), {})).status).toBe(202);
    const form = await post(e, 'buyerEmail=a%40b.com&cardNumber=4000000000000003', { 'content-type': 'application/x-www-form-urlencoded' });
    expect(form.status).toBe(422);
  });

  it('consulta_200_qualquer_canal_e_status_cru', async () => {
    const { db, req, post } = setup();
    const e = novoEvento(db, { capacity: 8 });
    const api = ((await (await post(e, OK)).json()) as { ticketId: string; code: string });
    const r = await req(`/api/partner/tickets/${api.ticketId}`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ticketId: api.ticketId, code: api.code, eventId: e, status: 'pending', checkedIn: false });
    const vit = inserirIngresso(db, e, { channel: 'vitrine', participant: 'usr_part' });
    expect(((await (await req(`/api/partner/tickets/${vit}`)).json()) as { status: string }).status).toBe('pending');
    for (const s of ['confirmed', 'declined', 'cancelled']) {
      const id = inserirIngresso(db, e);
      db.prepare('UPDATE tickets SET status=? WHERE id=?').run(s, id);
      expect(((await (await req(`/api/partner/tickets/${id}`)).json()) as { status: string }).status).toBe(s);
    }
    const rf = inserirIngresso(db, e);
    db.prepare("UPDATE tickets SET status='confirmed' WHERE id=?").run(rf);
    db.prepare("UPDATE tickets SET status='refunded' WHERE id=?").run(rf);
    expect(((await (await req(`/api/partner/tickets/${rf}`)).json()) as { status: string }).status).toBe('refunded');
    const ck = inserirIngresso(db, e);
    db.prepare("UPDATE tickets SET status='confirmed' WHERE id=?").run(ck);
    db.prepare('UPDATE tickets SET checked_in=1 WHERE id=?').run(ck);
    expect(((await (await req(`/api/partner/tickets/${ck}`)).json()) as { checkedIn: boolean }).checkedIn).toBe(true);
    db.prepare("UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(e);
    expect((await req(`/api/partner/tickets/${ck}`)).status).toBe(200);
  });

  it('consulta_404_ticket_not_found', async () => {
    const { db, req, post } = setup();
    const e = novoEvento(db);
    const t = (await (await post(e, OK)).json()) as { ticketId: string; code: string };
    for (const id of ['tkt_zzzzzzzz', 'abc', 'tkt_', '0', '%20', "tkt_zzzzzzzz%27%20OR%201%3D1--", '..%2F..%2Fhealth', t.ticketId.toUpperCase(), t.code]) {
      const r = await req(`/api/partner/tickets/${id}`);
      expect(r.status).toBe(404);
      expect(await r.json()).toEqual({ error: 'ticket_not_found' });
      expect(r.headers.get('content-type')).toMatch(/^application\/json/);
    }
  });

  it('respostas_nao_vazam_cartao_nem_email', async () => {
    const { db, req, post } = setup();
    const e = novoEvento(db);
    const r1 = await post(e, OK);
    const t = ((await r1.clone().json()) as { ticketId: string }).ticketId;
    const txt = (await r1.text()) + (await (await req(`/api/partner/tickets/${t}`)).text()) + (await (await req('/api/partner/events')).text());
    expect(txt).not.toMatch(/4000000000000003|ana@example\.com/);
  });

  it('parametros_da_lista_ignorados', async () => {
    const { req } = setup();
    expect((await req('/api/partner/events?x=1&limit=0&evento=evt_zzz')).status).toBe(200);
  });
});
