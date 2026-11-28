import { describe, expect, it } from 'vitest';
import { gerarCodigoIngresso, gerarIdIngresso } from '../../src/tickets/code.js';

describe('identificadores de ingresso', () => {
  it('codigo_8_caracteres_a_z_0_9', () => {
    const cont = new Map<string, number>();
    for (let i = 0; i < 10000; i++) {
      const c = gerarCodigoIngresso();
      expect(c).toMatch(/^[A-Z0-9]{8}$/);
      for (const ch of c) cont.set(ch, (cont.get(ch) ?? 0) + 1);
    }
    expect(cont.size).toBe(36);
    // 80 000 amostras / 36 ~ 2222 por símbolo; tolerância grosseira para achar viés de módulo.
    for (const [, n] of cont) {
      expect(n).toBeGreaterThan(1900);
      expect(n).toBeLessThan(2550);
    }
  });

  it('id_tkt_8_caracteres', () => {
    const vistos = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const id = gerarIdIngresso();
      expect(id).toMatch(/^tkt_[a-z0-9]{8}$/);
      vistos.add(id);
    }
    expect(vistos.size).toBe(1000);
  });
});
