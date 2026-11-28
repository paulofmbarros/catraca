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
import { transicionarIngresso, marcarCheckIn } from '../../src/tickets/transitions.js';

const falha = vi.hoisted(() => ({ ligada: false }));
vi.mock('../../src/dashboard/painel.js', async (orig) => {
  const m = await orig<typeof import('../../src/dashboard/painel.js')>();
  return {
    ...m,
    calcularPainel: (...a: Parameters<typeof m.calcularPainel>) => {
      if (falha.ligada) throw new Error('banco indisponivel de proposito');
      return m.calcularPainel(...a);
    },
  };
});

const dirs: string[] = [];
afterEach(() => {
  falha.ligada = false;
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-painel-'));
  dirs.push(dir);
  const db = openDb(path.join(dir, 't.db'));
  migrate(db);
  seed(db);
  const app = createApp({ config: loadConfig({}), db });
  const base = 'http://localhost:3001';
  const get = (p: string, cookie?: string) => app.request(base + p, { headers: cookie ? { cookie } : {} });
  const login = async (email: string, password: string) =>
    ((await app.request(base + '/login', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ email, password }).toString(),
    })).headers.get('set-cookie') ?? '').split(';')[0]!;
  const A = await login('organizador.a@catraca.test', 'Organizador-A-1');
  const B = await login('organizador.b@catraca.test', 'Organizador-B-1');
  const P = await login('participante@catraca.test', 'Participante-1');
  const evento = (capacity: number, priceCents = 10000, publicar = true) => {
    const e = criarEvento(db, { organizerId: 'usr_orgA', name: 'Festival Painel', startsAt: '2099-01-16T00:00:00.000Z', location: 'Rua', capacity, priceCents });
    if (publicar) publicarEvento(db, e.id);
    return e.id;
  };
  let n = 0;
  const ingresso = (eid: string, price: number, status: 'pending' | 'confirmed' = 'confirmed') => {
    n++;
    const id = `tkt_p${String(n).padStart(7, '0')}`;
    db.prepare(
      `INSERT INTO tickets (id, event_id, code, status, checked_in, price_paid_cents, channel, participant_id, buyer_email) VALUES (?, ?, ?, 'pending', 0, ?, 'api', NULL, 'x@y.com')`,
    ).run(id, eid, `P${String(n).padStart(7, '0')}`, price);
    if (status === 'confirmed') transicionarIngresso(db, id, 'pending', 'confirmed');
    return id;
  };
  const pagina = async (id: string, cookie = A) => (await get(`/organizer/events/${id}`, cookie)).text();
  return { db, get, A, B, P, evento, ingresso, pagina };
}

const texto = (h: string) => h.replace(/<[^>]+>/g, '');

describe('seção Painel na página de gestão', () => {
  it('pagina_do_dono_mostra_painel_com_rotulos', async () => {
    const { evento, get, A } = await setup();
    const id = evento(4);
    const r = await get(`/organizer/events/${id}`, A);
    expect(r.status).toBe(200);
    const t = texto(await r.text());
    for (const s of ['Painel', 'Confirmados: 0', 'Pendentes: 0', 'Check-ins: 0', 'Vagas disponíveis: 4', 'Receita: R$ 0,00', 'Estornados: 0']) expect(t).toContain(s);
  });

  it('exemplo_do_prd_350_reais', async () => {
    const { evento, ingresso, pagina } = await setup();
    const id = evento(3);
    ingresso(id, 10000);
    ingresso(id, 10000);
    ingresso(id, 15000);
    const t = texto(await pagina(id));
    for (const s of ['Confirmados: 3', 'Pendentes: 0', 'Check-ins: 0', 'Vagas disponíveis: 0', 'Receita: R$ 350,00', 'Estornados: 0']) expect(t).toContain(s);
  });

  it('recarregar_reflete_mudancas_sem_reiniciar', async () => {
    const { db, evento, ingresso, pagina } = await setup();
    const id = evento(3);
    expect(texto(await pagina(id))).toContain('Confirmados: 0');
    const t1 = ingresso(id, 10000);
    ingresso(id, 10000, 'pending');
    marcarCheckIn(db, t1);
    const t = texto(await pagina(id));
    expect(t).toContain('Confirmados: 1');
    expect(t).toContain('Pendentes: 1');
    expect(t).toContain('Check-ins: 1');
    expect(t).toContain('Vagas disponíveis: 1');
    expect(t).toContain('Receita: R$ 100,00');
  });

  it('painel_antes_das_outras_secoes', async () => {
    const { evento, pagina } = await setup();
    const h = await pagina(evento(2));
    expect(h).toContain('id="painel"');
    // Ordem 10 vem antes de qualquer seção de ordem maior (as demais features entram em 20, 30, 90).
    const outras = [...h.matchAll(/data-secao="([^"]+)"/g)].map((m) => m[1]);
    expect(outras[0]).toBe('painel');
  });

  it('nao_dono_nao_ve_numeros', async () => {
    const { evento, ingresso, get, B, P } = await setup();
    const id = evento(3);
    ingresso(id, 15000);
    ingresso(id, 20000);
    const url = `/organizer/events/${id}`;
    const rb = await get(url, B);
    const rx = await get('/organizer/events/evt_inexistente', B);
    const rp = await get(url, P);
    const rv = await get(url);
    expect([rb.status, rp.status, rv.status]).toEqual([404, 403, 302]);
    const tb = await rb.text();
    for (const t of [tb, await rp.text()]) {
      expect(t).not.toContain('Festival Painel');
      expect(t).not.toContain('Confirmados:');
      expect(t).not.toContain('R$ 350,00');
    }
    expect(tb).toBe(await rx.text());
    expect((await get(url)).headers.get('location')).toContain('/login');
  });

  it('falha_do_calculo_vira_secao_indisponivel', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { evento, pagina, get, A } = await setup();
    const id = evento(3);
    falha.ligada = true;
    const r = await get(`/organizer/events/${id}`, A);
    expect(r.status).toBe(200);
    const h = await r.text();
    expect(h).toContain('Seção indisponível');
    for (const s of ['Confirmados:', 'Pendentes:', 'Vagas disponíveis:', 'Receita:']) expect(h).not.toContain(s);
    expect(h).toContain('Festival Painel');
    falha.ligada = false;
    expect(texto(await pagina(id))).toContain('Confirmados: 0');
  });

  it('receita_formata_milhar', async () => {
    const { evento, ingresso, pagina } = await setup();
    const id = evento(5, 123456);
    for (let i = 0; i < 3; i++) ingresso(id, 123456);
    expect(texto(await pagina(id))).toContain('Receita: R$ 3.703,68');
  });

  it('painel_aparece_em_rascunho_e_cancelado', async () => {
    const { db, evento, pagina } = await setup();
    const rasc = evento(6, 10000, false);
    expect(texto(await pagina(rasc))).toContain('Vagas disponíveis: 6');
    const canc = evento(6);
    db.prepare("UPDATE events SET status='cancelled', cancelled_at=? WHERE id=?").run('2099-01-01T00:00:00.000Z', canc);
    const t = texto(await pagina(canc));
    expect(t).toContain('Vagas disponíveis: 0');
    expect(t).toContain('Receita: R$ 0,00');
  });

  it('nenhuma_rota_propria', async () => {
    const { evento, get, A } = await setup();
    const id = evento(2);
    for (const s of ['painel', 'dashboard']) expect((await get(`/organizer/events/${id}/${s}`, A)).status).toBe(404);
  });
});
