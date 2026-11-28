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

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-http-'));
  dirs.push(dir);
  const db = openDb(path.join(dir, 't.db'));
  migrate(db);
  seed(db);
  const config = loadConfig({});
  const app = createApp({ config, db });
  const base = 'http://localhost:3001';
  const form = (p: string, data: Record<string, string>, headers: Record<string, string> = {}) =>
    app.request(base + p, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
      body: new URLSearchParams(data).toString(),
    });
  const get = (p: string, cookie?: string) => app.request(base + p, { headers: cookie ? { cookie } : {} });
  const cookieOf = (r: Response) => (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const login = async (email: string, password: string) => cookieOf(await form('/login', { email, password }));
  return { app, db, config, form, get, cookieOf, login };
}

const ana = { name: 'Ana Teste', email: 'Ana1@Example.com', password: 'senha-12345' };

describe('cadastro', () => {
  it('cadastro_cria_participante_e_loga', async () => {
    const { form, get, cookieOf, db } = setup();
    const r = await form('/register', ana);
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe('/');
    const sc = r.headers.get('set-cookie')!;
    for (const a of ['catraca_session=', 'HttpOnly', 'SameSite=Lax', 'Path=/']) expect(sc).toContain(a);
    expect(db.prepare("SELECT role FROM users WHERE email='ana1@example.com'").get()).toEqual({ role: 'participant' });
    const home = await (await get('/', cookieOf(r))).text();
    expect(home).toContain('Ana Teste');
    expect(home).toContain('Sair');
  });

  it('visitante vê Entrar e Cadastrar e não vê Sair', async () => {
    const { get } = setup();
    const home = await (await get('/')).text();
    expect(home).toContain('Entrar');
    expect(home).toContain('Cadastrar');
    expect(home).not.toContain('Sair');
  });

  it('formulário de cadastro não tem campo de papel', async () => {
    const { get } = setup();
    const html = await (await get('/register')).text();
    expect(html).toContain('name="name"');
    expect(html).toContain('name="email"');
    expect(html).toContain('name="password"');
    expect(html.toLowerCase()).not.toContain('role');
    expect(html.toLowerCase()).not.toContain('organizer');
  });

  it('cadastro_ignora_campo_role', async () => {
    const { form, get, cookieOf, db } = setup();
    const r = await form('/register', { name: 'Eve', email: 'eve@example.com', password: 'senha-12345', role: 'organizer' });
    expect(r.status).toBe(303);
    expect(db.prepare("SELECT role FROM users WHERE email='eve@example.com'").get()).toEqual({ role: 'participant' });
    expect((await get('/organizer', cookieOf(r))).status).toBe(403);
  });

  it('cadastro_email_duplicado_case_insensitive', async () => {
    const { form, db } = setup();
    await form('/register', ana);
    const r = await form('/register', { ...ana, name: 'Outra', email: 'ANA1@EXAMPLE.COM' });
    expect(r.status).toBe(409);
    expect(await r.text()).toContain('Este e-mail já está cadastrado');
    expect(r.headers.get('set-cookie')).toBeNull();
    expect(db.prepare("SELECT COUNT(*) AS n FROM users WHERE lower(email)='ana1@example.com'").get()).toEqual({ n: 1 });
  });

  it('validação: mensagens, 422, sem cookie e sem conta', async () => {
    const { form, db } = setup();
    const casos: [Record<string, string>, string][] = [
      [{ ...ana, password: '1234567' }, 'A senha deve ter pelo menos 8 caracteres'],
      [{ ...ana, email: 'abc' }, 'E-mail inválido'],
      [{ ...ana, name: '' }, 'Campo obrigatório'],
      [{ ...ana, name: 'a'.repeat(101) }, 'O nome deve ter no máximo 100 caracteres'],
    ];
    for (const [data, msg] of casos) {
      const r = await form('/register', data);
      expect(r.status).toBe(422);
      expect(await r.text()).toContain(msg);
      expect(r.headers.get('set-cookie')).toBeNull();
    }
    expect(db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='participant'").get()).toEqual({ n: 1 }); // só a da seed
  });

  it('cadastro_concorrente_mesmo_email: um 303 e nove 409, uma conta', async () => {
    const { form, db } = setup();
    const rs = await Promise.all(Array.from({ length: 10 }, () => form('/register', { ...ana, email: 'conc@example.com' })));
    const codes = rs.map((r) => r.status).sort();
    expect(codes.filter((c) => c === 303)).toHaveLength(1);
    expect(codes.filter((c) => c === 409)).toHaveLength(9);
    expect(db.prepare("SELECT COUNT(*) AS n FROM users WHERE email='conc@example.com'").get()).toEqual({ n: 1 });
  });
});

describe('login e logout', () => {
  it('participante da seed entra (e-mail em outra caixa também) e vai para /', async () => {
    const { form } = setup();
    for (const email of ['participante@catraca.test', 'PARTICIPANTE@CATRACA.TEST']) {
      const r = await form('/login', { email, password: 'Participante-1' });
      expect(r.status).toBe(303);
      expect(r.headers.get('location')).toBe('/');
      expect(r.headers.get('set-cookie')).toContain('catraca_session=');
    }
  });

  it('login_organizador_vai_para_organizer e organizer_organizador_200', async () => {
    const { form, get, cookieOf } = setup();
    for (const [email, password] of [['organizador.a@catraca.test', 'Organizador-A-1'], ['organizador.b@catraca.test', 'Organizador-B-1']] as const) {
      const r = await form('/login', { email, password });
      expect(r.status).toBe(303);
      expect(r.headers.get('location')).toBe('/organizer');
      const page = await get('/organizer', cookieOf(r));
      expect(page.status).toBe(200);
      expect(await page.text()).toContain('Área do organizador');
    }
  });

  it('login_mensagem_igual_para_email_inexistente_e_senha_errada', async () => {
    const { form } = setup();
    const a = await form('/login', { email: 'participante@catraca.test', password: 'errada-123' });
    const b = await form('/login', { email: 'ninguem@example.com', password: 'errada-123' });
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(await a.text()).toContain('E-mail ou senha incorretos');
    expect(await b.text()).toContain('E-mail ou senha incorretos');
    expect(a.headers.get('set-cookie')).toBeNull();
    expect(b.headers.get('set-cookie')).toBeNull();
  });

  it('login com campo vazio: 422 Campo obrigatório', async () => {
    const { form } = setup();
    const r = await form('/login', { email: '', password: '' });
    expect(r.status).toBe(422);
    expect(await r.text()).toContain('Campo obrigatório');
  });

  it('logout invalida a sessão no servidor e limpa o cookie; sem cookie também 303', async () => {
    const { form, get, login } = setup();
    const cookie = await login('participante@catraca.test', 'Participante-1');
    const out = await form('/logout', {}, { cookie });
    expect(out.status).toBe(303);
    expect(out.headers.get('location')).toBe('/');
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
    // o valor antigo do cookie não vale mais
    expect((await get('/organizer', cookie)).status).toBe(302);
    const home = await (await get('/', cookie)).text();
    expect(home).not.toContain('Sair');
    expect((await form('/logout', {})).status).toBe(303);
  });

  it('já logado: /login e /register redirecionam', async () => {
    const { get, login } = setup();
    const cookie = await login('organizador.a@catraca.test', 'Organizador-A-1');
    expect((await get('/login', cookie)).headers.get('location')).toBe('/organizer');
    expect((await get('/register', cookie)).headers.get('location')).toBe('/');
  });
});

describe('área do organizador e chave de parceiro (app completo)', () => {
  it('visitante: 302 /login em /organizer, /organizer/events, evento e POST', async () => {
    const { app, get } = setup();
    for (const p of ['/organizer', '/organizer/events', '/organizer/events/evt_xxxx']) {
      const r = await get(p);
      expect(r.status, p).toBe(302);
      expect(r.headers.get('location')).toBe('/login');
    }
    const post = await app.request('http://localhost:3001/organizer/events', { method: 'POST' });
    expect(post.status).toBe(302);
  });

  it('participante: 403 com texto em toda a área, inclusive POST', async () => {
    const { app, get, login } = setup();
    const cookie = await login('participante@catraca.test', 'Participante-1');
    for (const p of ['/organizer', '/organizer/events', '/organizer/events/evt_xxxx']) {
      const r = await get(p, cookie);
      expect(r.status, p).toBe(403);
      expect(await r.text()).toContain('Acesso restrito a organizadores');
    }
    const post = await app.request('http://localhost:3001/organizer/events', { method: 'POST', headers: { cookie } });
    expect(post.status).toBe(403);
  });

  it('cookie forjado nunca dá 500', async () => {
    const { get } = setup();
    for (const v of ['abc', 'a'.repeat(200), '%%%', '']) {
      expect((await get('/organizer', `catraca_session=${v}`)).status).toBe(302);
    }
  });

  it('API de parceiro: 401 sem chave/errada e não-401 com a chave', async () => {
    const { app, config } = setup();
    for (const p of ['/api/partner/events', '/api/partner/tickets/tkt_x']) {
      for (const h of [{}, { 'x-api-key': 'errada' }] as Record<string, string>[]) {
        const r = await app.request('http://localhost:3001' + p, { headers: h });
        expect(r.status).toBe(401);
        expect(await r.json()).toEqual({ error: 'unauthorized' });
      }
      const ok = await app.request('http://localhost:3001' + p, { headers: { 'x-api-key': config.partnerApiKey } });
      expect(ok.status).not.toBe(401);
    }
  });

  it('origin cruzado em POST de login: 403 sem cookie; com o mesmo origin: 303', async () => {
    const { form } = setup();
    const data = { email: 'participante@catraca.test', password: 'Participante-1' };
    const ruim = await form('/login', data, { origin: 'http://evil.example' });
    expect(ruim.status).toBe(403);
    expect(ruim.headers.get('set-cookie')).toBeNull();
    expect((await form('/login', data, { origin: 'http://localhost:3001' })).status).toBe(303);
  });

  it('mensagens de erro e dados do formulário não vazam a senha', async () => {
    const { form } = setup();
    const r = await form('/register', { ...ana, password: 'curta' });
    expect(await r.text()).not.toContain('curta');
  });
});
