import { spawn } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { calcularPainel } from '../../src/dashboard/painel.js';
import { inserirIngresso, novoEvento, setupDb } from '../tickets/helpers.js';

const ESCRITOR = path.resolve('tests/dashboard/escritor.ts');

describe('consistência do painel', () => {
  it('leitura_em_um_instante_nao_conta_ingresso_duas_vezes', async () => {
    const { db, dbPath } = setupDb();
    const e = novoEvento(db, { capacity: 60, priceCents: 7000 });
    for (let i = 0; i < 50; i++) {
      const id = inserirIngresso(db, e, { price: 7000 });
      db.prepare("UPDATE tickets SET status='confirmed' WHERE id=?").run(id);
    }
    const filho = spawn(process.execPath, ['--import', 'tsx', ESCRITOR, dbPath, e], { env: { ...process.env, NODE_ENV: 'test' } });
    let saida = '';
    let terminou = false;
    filho.stdout.on('data', (d) => (saida += String(d)));
    const fechou = new Promise<void>((res) => filho.on('close', () => ((terminou = true), res())));
    while (!saida.includes('pronto')) await new Promise((r) => setTimeout(r, 10));

    let leituras = 0;
    const vistos = new Set<number>();
    while (leituras < 500 || !terminou) {
      const p = calcularPainel(db, e)!;
      expect(p.confirmados + p.estornados).toBe(50);
      expect(p.receitaCentavos).toBe(p.confirmados * 7000);
      vistos.add(p.estornados);
      leituras++;
      if (leituras % 20 === 0) await new Promise((r) => setTimeout(r, 1));
      if (leituras > 200_000) break;
    }
    await fechou;
    expect(saida).toContain('fim');
    expect(calcularPainel(db, e)).toMatchObject({ confirmados: 0, estornados: 50, receitaCentavos: 0 });
    // O escritor realmente rodou durante as leituras (viu estados intermediários).
    expect(vistos.size).toBeGreaterThan(2);
  }, 60_000);
});
