import { describe, expect, it } from 'vitest';
import { centavosParaCampo, estadoEdicao, guardarEstado } from '../../../src/events/edit/estado.js';

describe('estado de edição', () => {
  it('centavos_para_campo_formata_virgula', () => {
    expect(centavosParaCampo(10000)).toBe('100,00');
    expect(centavosParaCampo(15050)).toBe('150,50');
    expect(centavosParaCampo(5)).toBe('0,05');
  });
  it('estado é por contexto', () => {
    const a = {} as never;
    const b = {} as never;
    guardarEstado(a, { valores: { name: 'x' }, erros: {} });
    expect(estadoEdicao.get(a)?.valores.name).toBe('x');
    expect(estadoEdicao.get(b)).toBeUndefined();
  });
});
