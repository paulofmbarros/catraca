import { describe, expect, it } from 'vitest';
import { formatarDataHora, formatarInicioIso, formatarReais, paraCampoDataHora } from '../../src/events/format.js';

describe('formatadores', () => {
  it('formatar_reais', () => {
    expect(formatarReais(35000)).toBe('R$ 350,00');
    expect(formatarReais(1)).toBe('R$ 0,01');
    expect(formatarReais(10000)).toBe('R$ 100,00');
    expect(formatarReais(1999)).toBe('R$ 19,99');
    expect(formatarReais(100000000)).toBe('R$ 1.000.000,00');
  });

  it('datas em -03:00', () => {
    const utc = '2099-01-16T00:00:00.000Z';
    expect(formatarDataHora(utc)).toBe('15/01/2099 21:00');
    expect(formatarInicioIso(utc)).toBe('2099-01-15T21:00:00-03:00');
    expect(paraCampoDataHora(utc)).toBe('2099-01-15T21:00');
    expect(formatarDataHora('2099-01-15T00:30:00.000Z')).toBe('14/01/2099 21:30');
    expect(formatarDataHora('2099-03-01T02:00:00.000Z')).toBe('28/02/2099 23:00');
  });
});
