import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { openDb } from '../../src/db/index.js';
import { migrate } from '../../src/db/migrate.js';
import { seed } from '../../src/db/seed.js';
import { criarEvento, publicarEvento } from '../../src/events/repository.js';
import { buscarIngressoPorId } from '../../src/tickets/repository.js';
import { ingressoEm, type inserirIngresso } from '../tickets/helpers.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

export async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-ckhttp-'));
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
  const evento = (org = 'usr_orgA', publicar = true) => {
    const e = criarEvento(db, { organizerId: org, name: 'Jazz', startsAt: '2099-01-16T00:00:00.000Z', location: 'Rua', capacity: 50, priceCents: 1000 });
    if (publicar) publicarEvento(db, e.id);
    return e.id;
  };
  const confirmado = (ev: string, over: Parameters<typeof inserirIngresso>[2] = {}) => {
    const id = ingressoEm(db, ev, 'confirmed');
    if (over.channel) db.prepare('UPDATE tickets SET channel=? WHERE id=?').run(over.channel, id);
    return { id, code: buscarIngressoPorId(db, id)!.code };
  };
  const checar = (ev: string, code: string, cookie = A, headers: Record<string, string> = {}): Promise<Response> =>
    Promise.resolve(post(`/organizer/events/${ev}/check-in`, { code }, cookie, headers));
  const resultado = (html: string) => /<p id="resultado-checkin"[^>]*data-resultado="([^"]+)"[^>]*>([^<]*)<\/p>/.exec(html)?.slice(1);
  return { db, app, get, post, A, B, P, evento, confirmado, checar, resultado };
}

