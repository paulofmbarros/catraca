import { describe, expect, it } from 'vitest';
import { comprar } from '../../src/tickets/purchase.js';
import { buscarIngressoPorId } from '../../src/tickets/repository.js';
import { transicionarIngresso } from '../../src/tickets/transitions.js';
import { sonda } from './probe-helpers.js';
import { novoEvento, setupDb } from './helpers.js';

const CARTAO = '4000000000000003';
const T = 120_000;

describe('concorrência real (processos separados)', () => {
  it('concorrencia_30_processos_lotacao_5', () => {
    const { db, dbPath } = setupDb();
    for (let rodada = 0; rodada < 2; rodada++) {
      const e = novoEvento(db, { capacity: 5 });
      const r = sonda(dbPath, 'rajada', e, '30').json;
      expect(r).toMatchObject({ criado: 5, sold_out: 25, outros: 0, ocupadas: 5, codigosDistintos: 5 });
      expect((db.prepare('SELECT count(*) n FROM tickets WHERE event_id=?').get(e) as { n: number }).n).toBe(5);
    }
  }, T);

  it('concorrencia_ultima_vaga', () => {
    const { db, dbPath } = setupDb();
    const e = novoEvento(db, { capacity: 1 });
    expect(sonda(dbPath, 'rajada', e, '20').json).toMatchObject({ criado: 1, sold_out: 19, outros: 0 });
  }, T);

  it('concorrencia_compra_x_reducao_de_lotacao', () => {
    const { db, dbPath } = setupDb();
    for (let i = 0; i < 10; i++) {
      const e = novoEvento(db, { capacity: 10 });
      const r = sonda(dbPath, 'rajada', e, '15', '--lotacao', '4').json;
      const cap = (db.prepare('SELECT capacity c FROM events WHERE id=?').get(e) as { c: number }).c;
      const oc = (db.prepare("SELECT count(*) n FROM tickets WHERE event_id=? AND status IN ('pending','confirmed')").get(e) as { n: number }).n;
      expect(r.outros).toBe(0);
      expect(oc).toBeLessThanOrEqual(cap);
      expect(r.lotacaoFinal).toBe(cap);
      expect(r.lotacaoAceita).toBe(cap === 4);
      if (r.lotacaoAceita === false) expect(oc).toBe(10);
    }
  }, T);

  it('concorrencia_compra_x_cancelamento_simulado', () => {
    const { db, dbPath } = setupDb();
    for (let i = 0; i < 10; i++) {
      const e = novoEvento(db, { capacity: 8 });
      const r = sonda(dbPath, 'rajada', e, '20', '--cancelar').json;
      expect(r.outros).toBe(0);
      expect(r.cancelado).toBe(true);
      expect(r.criado + r.sold_out + r.event_not_available).toBe(20);
      const depois = db
        .prepare('SELECT count(*) n FROM tickets t JOIN events e ON e.id=t.event_id WHERE e.id=? AND t.created_at > e.cancelled_at')
        .get(e) as { n: number };
      expect(depois.n).toBe(0);
      expect(comprar(db, e, { email: 'z@example.com' }, CARTAO, 'api').resultado).toBe('event_not_available');
    }
  }, T);

  it('concorrencia_checkin_unico', () => {
    const { db, dbPath } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    const r = comprar(db, e, { email: 'a@example.com' }, CARTAO, 'api');
    if (r.resultado !== 'criado') throw new Error();
    transicionarIngresso(db, r.ingresso.id, 'pending', 'confirmed');
    expect(sonda(dbPath, 'checkin-rajada', r.ingresso.id, '20').json).toEqual({ marcados: 1, naoMarcados: 19 });
    expect(buscarIngressoPorId(db, r.ingresso.id)!.checkedIn).toBe(true);
  }, T);

  it('concorrencia_disputa_de_transicao', () => {
    const { db, dbPath } = setupDb();
    const e = novoEvento(db, { capacity: 10 });
    for (let i = 0; i < 10; i++) {
      const r = comprar(db, e, { email: `a${i}@example.com` }, CARTAO, 'api');
      if (r.resultado !== 'criado') throw new Error();
      const out = sonda(dbPath, 'disputa-transicao', r.ingresso.id, 'pending', 'confirmed,declined,cancelled').json;
      const vencedores = out.resultados.filter((x: { ok: boolean }) => x.ok);
      expect(vencedores).toHaveLength(1);
      expect(out.resultados.filter((x: { ok: boolean; motivo?: string }) => !x.ok).every((x: { motivo: string }) => x.motivo === 'status_divergente')).toBe(true);
      expect(out.statusFinal).toBe(vencedores[0].para);
      expect(buscarIngressoPorId(db, r.ingresso.id)!.status).toBe(out.statusFinal);
    }
  }, T);

  it('concorrencia_com_escritor_externo', async () => {
    const { db, dbPath } = setupDb();
    const e = novoEvento(db, { capacity: 5 });
    let parar = false;
    const escritor = (async () => {
      let i = 0;
      while (!parar) {
        db.prepare("UPDATE events SET name = ? WHERE id = ?").run(`Jazz ${i++}`, e);
        await new Promise((r) => setTimeout(r, 2));
      }
    })();
    const { spawn } = await import('node:child_process');
    const out: string = await new Promise((resolve) => {
      const p = spawn(process.execPath, ['--import', 'tsx', 'src/tickets/probe.ts', 'rajada', e, '30'], { env: { ...process.env, DB_PATH: dbPath, NODE_ENV: 'test' } });
      let s = '';
      p.stdout.on('data', (d) => (s += d));
      p.on('close', () => resolve(s));
    });
    parar = true;
    await escritor;
    expect(JSON.parse(out.trim())).toMatchObject({ criado: 5, sold_out: 25, outros: 0 });
  }, T);
});
