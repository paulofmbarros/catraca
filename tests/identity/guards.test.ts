import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Hono } from 'hono';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { openDb } from '../../src/db/index.js';
import { migrate } from '../../src/db/migrate.js';
import { seed } from '../../src/db/seed.js';
import {
  carregarSessao, checarOrigem, exigirChaveParceiro, exigirDonoDoEvento, exigirOrganizador, exigirParticipante,
  usuarioAtual, type AppEnv,
} from '../../src/identity/guards.js';
import { createSession } from '../../src/identity/session.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-guards-'));
  dirs.push(dir);
  const db = openDb(path.join(dir, 't.db'));
  migrate(db);
  seed(db);
  const config = loadConfig({});
  const app = new Hono<AppEnv>();
  app.use('*', carregarSessao({ db, config }));
  app.use('*', checarOrigem);
  app.use('/api/partner/*', exigirChaveParceiro);
  app.use('/organizer/*', exigirOrganizador);
  app.get('/p', exigirParticipante, (c) => c.text(`part:${usuarioAtual(c)!.email}`));
  app.get('/organizer/x', (c) => c.text('org'));
  app.get('/api/partner/events', (c) => c.json([]));
  app.post('/api/partner/events/evt_x/purchases', (c) => c.json({ ok: true }, 202));
  app.post('/form', (c) => c.text('ok'));
  const eventos: Record<string, { organizerId: string }> = { evt_a: { organizerId: 'usr_orgA' } };
  app.get('/organizer/events/:id', (c) => {
    const negado = exigirDonoDoEvento(c, eventos[c.req.param('id')]);
    return negado ?? c.text('dono');
  });
  const cookie = (userId: string) => `catraca_session=${createSession(db, userId).token}`;
  return { app, cookie, config };
}

const get = (app: Hono<AppEnv>, p: string, headers: Record<string, string> = {}) =>
  app.request(`http://localhost:3001${p}`, { headers });

describe('guardas de papel', () => {
  it('organizer_visitante_redireciona_login', async () => {
    const { app } = setup();
    const r = await get(app, '/organizer/x');
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('/login');
  });

  it('organizer_participante_403', async () => {
    const { app, cookie } = setup();
    const r = await get(app, '/organizer/x', { cookie: cookie('usr_part') });
    expect(r.status).toBe(403);
    expect(await r.text()).toContain('Acesso restrito a organizadores');
  });

  it('organizer_organizador_200', async () => {
    const { app, cookie } = setup();
    for (const id of ['usr_orgA', 'usr_orgB']) {
      const r = await get(app, '/organizer/x', { cookie: cookie(id) });
      expect(r.status).toBe(200);
    }
  });

  it('exigirParticipante: visitante 302, organizador 403, participante passa', async () => {
    const { app, cookie } = setup();
    expect((await get(app, '/p')).status).toBe(302);
    const org = await get(app, '/p', { cookie: cookie('usr_orgA') });
    expect(org.status).toBe(403);
    expect(await org.text()).toContain('Acesso restrito a participantes');
    const ok = await get(app, '/p', { cookie: cookie('usr_part') });
    expect(await ok.text()).toBe('part:participante@catraca.test');
  });

  it('cookie_forjado_vira_visitante', async () => {
    const { app } = setup();
    for (const v of ['abc', 'x'.repeat(200)]) {
      const r = await get(app, '/organizer/x', { cookie: `catraca_session=${v}` });
      expect(r.status).toBe(302);
    }
  });
});

describe('guarda de chave de parceiro', () => {
  it('parceiro_sem_chave_401_nas_rotas (sem, errada, vazia)', async () => {
    const { app } = setup();
    const variacoes: Record<string, string>[] = [{}, { 'x-api-key': 'errada' }, { 'x-api-key': '' }];
    for (const headers of variacoes) {
      for (const [method, p] of [['GET', '/api/partner/events'], ['POST', '/api/partner/events/evt_x/purchases'], ['GET', '/api/partner/tickets/tkt_x'], ['GET', '/api/partner/qualquer']] as const) {
        const r = await app.request(`http://localhost:3001${p}`, { method, headers, body: method === 'POST' ? '{}' : undefined });
        expect(r.status, `${method} ${p}`).toBe(401);
        expect(await r.json()).toEqual({ error: 'unauthorized' });
        expect(r.headers.get('content-type')).toContain('application/json');
      }
    }
  });

  it('parceiro_chave_correta_nao_e_401', async () => {
    const { app, config } = setup();
    const r = await get(app, '/api/partner/events', { 'x-api-key': config.partnerApiKey });
    expect(r.status).toBe(200);
  });

  it('chave_tem_precedencia_sobre_corpo_invalido', async () => {
    const { app } = setup();
    const r = await app.request('http://localhost:3001/api/partner/events/evt_x/purchases', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"cardNumber":"123"}',
    });
    expect(r.status).toBe(401);
  });
});

describe('checagem de Origin', () => {
  it('origin_diferente_em_post_403', async () => {
    const { app } = setup();
    const r = await app.request('http://localhost:3001/form', { method: 'POST', headers: { origin: 'http://evil.example' } });
    expect(r.status).toBe(403);
  });

  it('mesmo origin e sem origin passam; origin inválido bloqueia; GET ignora', async () => {
    const { app } = setup();
    const post = (h: Record<string, string>) => app.request('http://localhost:3001/form', { method: 'POST', headers: h });
    expect((await post({ origin: 'http://localhost:3001' })).status).toBe(200);
    expect((await post({})).status).toBe(200);
    expect((await post({ origin: 'null' })).status).toBe(403);
    expect((await get(app, '/p', { origin: 'http://evil.example' })).status).toBe(302);
  });
});

describe('exigirDonoDoEvento (INV-6)', () => {
  it('dono_do_evento_passa', async () => {
    const { app, cookie } = setup();
    const r = await get(app, '/organizer/events/evt_a', { cookie: cookie('usr_orgA') });
    expect(await r.text()).toBe('dono');
  });

  it('outro_organizador_e_inexistente_respondem_igual', async () => {
    const { app, cookie } = setup();
    const c = cookie('usr_orgB');
    const alheio = await get(app, '/organizer/events/evt_a', { cookie: c });
    const inexistente = await get(app, '/organizer/events/evt_zzz', { cookie: c });
    expect(alheio.status).toBe(404);
    expect(inexistente.status).toBe(404);
    const [ta, ti] = [await alheio.text(), await inexistente.text()];
    expect(ta).toBe(ti);
    expect(ta).toContain('Evento não encontrado');
    expect(ta).not.toContain('evt_a');
    expect(alheio.headers.get('content-type')).toBe(inexistente.headers.get('content-type'));
  });

  it('participante_e_visitante_nao_passam_pela_guarda_de_area', async () => {
    const { app, cookie } = setup();
    expect((await get(app, '/organizer/events/evt_a')).status).toBe(302);
    expect((await get(app, '/organizer/events/evt_a', { cookie: cookie('usr_part') })).status).toBe(403);
  });
});
