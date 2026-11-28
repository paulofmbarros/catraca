import { describe, expect, it } from 'vitest';
import { MENSAGENS_CHECKIN, normalizarCodigo } from '../../src/checkin/mensagens.js';

describe('mensagens', () => {
  it('normaliza_espacos_e_maiusculas', () => {
    expect(normalizarCodigo(' k7q2 m9xa\t\n')).toBe('K7Q2M9XA');
    expect(normalizarCodigo('k7q2 m9xa')).toBe('K7Q2M9XA');
  });
  it('normaliza_nao_texto_como_vazio', () => {
    for (const v of [undefined, null, new File(['x'], 'a.txt'), ['A'], 12]) expect(normalizarCodigo(v)).toBe('');
  });
  it('constantes_exatas', () => {
    expect(MENSAGENS_CHECKIN).toEqual({
      invalido: 'Ingresso inválido para este evento',
      cancelado: 'Evento cancelado',
      nao_confirmado: 'Ingresso não confirmado',
      ja_utilizado: 'Ingresso já utilizado',
      liberado: 'Entrada liberada',
      erro: 'Não foi possível registrar o check-in. Tente novamente.',
    });
  });
});
