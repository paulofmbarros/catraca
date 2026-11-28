import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../../src/config.js';
import { BANDAS, respostaDoGateway, sortearAtrasoMs } from '../../../src/payments/gateway/outcomes.js';

describe('outcomes', () => {
  it('tabela_por_final', () => {
    expect(respostaDoGateway('0001')).toEqual({ resultado: 'approved', banda: 'curta' });
    expect(respostaDoGateway('0002')).toEqual({ resultado: 'declined', banda: 'curta' });
    expect(respostaDoGateway('0003')).toEqual({ resultado: 'approved', banda: 'longa' });
    expect(respostaDoGateway('0004')).toEqual({ resultado: 'declined', banda: 'longa' });
    for (const f of ['0000', '0005', '9999']) expect(respostaDoGateway(f)).toEqual({ resultado: 'declined', banda: 'curta' });
  });

  it('sorteio_dentro_das_bandas', () => {
    expect(sortearAtrasoMs('curta', { rng: () => 0 })).toBe(2000);
    expect(sortearAtrasoMs('curta', { rng: () => 0.999999 })).toBe(4500);
    expect(sortearAtrasoMs('longa', { rng: () => 0 })).toBe(30500);
    expect(sortearAtrasoMs('longa', { rng: () => 0.999999 })).toBe(39500);
    const meio = sortearAtrasoMs('curta', { rng: () => 0.5 });
    expect(meio).toBeGreaterThan(BANDAS.curta.minMs);
    expect(meio).toBeLessThan(BANDAS.curta.maxMs);
    for (let i = 0; i < 500; i++) {
      const v = sortearAtrasoMs('longa');
      expect(v).toBeGreaterThanOrEqual(30500);
      expect(v).toBeLessThanOrEqual(39500);
    }
  });

  it('escala_so_quando_informada', () => {
    expect(sortearAtrasoMs('curta', { rng: () => 0 })).toBe(2000);
    expect(sortearAtrasoMs('curta', { rng: () => 0, escala: 0.01 })).toBe(20);
  });

  it('config_ignora_escala_fora_de_test', () => {
    expect(loadConfig({ GATEWAY_DELAY_SCALE: '0.01' }).gatewayDelayScale).toBe(1);
    expect(loadConfig({ GATEWAY_DELAY_SCALE: '0.01', NODE_ENV: 'test' }).gatewayDelayScale).toBe(0.01);
  });
});
