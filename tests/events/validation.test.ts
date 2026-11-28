import { describe, expect, it } from 'vitest';
import { MSG_EVENTO as M, validarCamposEvento } from '../../src/events/validation.js';

const AGORA = new Date('2030-06-01T12:00:00.000Z');
const ok = { name: 'Jazz', startsAt: '2099-01-15T21:00', location: 'Rua', capacity: '2', price: '100,00' };
const v = (over: Record<string, unknown> = {}) => validarCamposEvento({ ...ok, ...over }, AGORA);

describe('validarCamposEvento (R01)', () => {
  it('preco_100_virgula_00_vira_10000', () => {
    expect(v({ price: '100,00' }).valor?.priceCents).toBe(10000);
    expect(v({ price: '100' }).valor?.priceCents).toBe(10000);
    expect(v({ price: '100.5' }).valor?.priceCents).toBe(10050);
    expect(v({ price: '0,01' }).valor?.priceCents).toBe(1);
  });
  it('preco_19_99_nao_perde_centavo', () => {
    expect(v({ price: '19,99' }).valor?.priceCents).toBe(1999);
  });
  it('preco_zero_negativo_texto_rejeitados', () => {
    for (const p of ['0', '0,00', '-10', 'abc', '1e3', '1.000,00', '100,'])
      expect(v({ price: p }).erros.price, p).toBe(M.preco);
  });
  it('preco_tres_casas_rejeitado', () => {
    expect(v({ price: '100,999' }).erros.price).toBe(M.precoCasas);
  });
  it('preco maximo', () => {
    expect(v({ price: '1000000' }).valor?.priceCents).toBe(100000000);
    expect(v({ price: '1000000,01' }).erros.price).toBe(M.precoMax);
    expect(v({ price: '99999999999999999999' }).erros.price).toBe(M.precoMax);
  });
  it('lotacao_limites', () => {
    expect(v({ capacity: '1' }).valor?.capacity).toBe(1);
    expect(v({ capacity: '007' }).valor?.capacity).toBe(7);
    for (const c of ['0', '-3', '1,5', '1.5', 'abc']) expect(v({ capacity: c }).erros.capacity, c).toBe(M.lotacao);
    expect(v({ capacity: '' }).erros.capacity).toBe(M.obrigatorio);
    expect(v({ capacity: '100000' }).valor?.capacity).toBe(100000);
    expect(v({ capacity: '100001' }).erros.capacity).toBe(M.lotacaoMax);
  });
  it('data_ontem_rejeitada_e_um_minuto_a_frente_aceita', () => {
    // AGORA = 09:00 em -03:00
    expect(v({ startsAt: '2030-05-31T09:00' }).erros.startsAt).toBe(M.passado);
    expect(v({ startsAt: '2030-06-01T08:59' }).erros.startsAt).toBe(M.passado);
    expect(v({ startsAt: '2030-06-01T09:00' }).erros.startsAt).toBe(M.passado);
    expect(v({ startsAt: '2030-06-01T09:01' }).erros.startsAt).toBeUndefined();
  });
  it('data_sem_offset_e_menos_tres', () => {
    expect(v({ startsAt: '2099-01-15T21:00' }).valor?.startsAt).toBe('2099-01-16T00:00:00.000Z');
    expect(v({ startsAt: '2099-01-15 21:00:30' }).valor?.startsAt).toBe('2099-01-16T00:00:30.000Z');
  });
  it('data_com_z_e_convertida', () => {
    expect(v({ startsAt: '2099-01-15T00:30:00Z' }).valor?.startsAt).toBe('2099-01-15T00:30:00.000Z');
    expect(v({ startsAt: '2099-01-15T21:00:00-03:00' }).valor?.startsAt).toBe('2099-01-16T00:00:00.000Z');
    expect(v({ startsAt: '2099-01-15T21:00:00+01:00' }).valor?.startsAt).toBe('2099-01-15T20:00:00.000Z');
  });
  it('data_inexistente_e_texto_invalidos', () => {
    for (const d of ['2099-02-30T10:00', 'texto', '2099-13-01T10:00', '2099-01-01T25:00', '99-01-01T10:00'])
      expect(v({ startsAt: d }).erros.startsAt, d).toBe(M.dataInvalida);
    expect(v({ startsAt: '' }).erros.startsAt).toBe(M.obrigatorio);
  });
  it('nome_e_local_limites_e_trim', () => {
    expect(v({ name: 'a'.repeat(120) }).valor).not.toBeNull();
    expect(v({ name: 'a'.repeat(121) }).erros.name).toBe(M.nomeMax);
    expect(v({ location: 'a'.repeat(200) }).valor).not.toBeNull();
    expect(v({ location: 'a'.repeat(201) }).erros.location).toBe(M.localMax);
    expect(v({ name: '   ' }).erros.name).toBe(M.obrigatorio);
    expect(v({ name: ' Com Espaços ' }).valor?.name).toBe('Com Espaços');
    expect(v({ name: ' ' + 'a'.repeat(120) + ' ' }).valor?.name).toHaveLength(120);
  });
  it('todos_os_campos_vazios_dao_cinco_erros', () => {
    const r = validarCamposEvento({ name: '', startsAt: '', location: '', capacity: '', price: '' }, AGORA);
    expect(Object.values(r.erros)).toEqual(Array(5).fill(M.obrigatorio));
    expect(r.valor).toBeNull();
    expect(Object.keys(validarCamposEvento({}, AGORA).erros)).toHaveLength(5);
  });
  it('valores nao string sao tratados como vazio', () => {
    expect(v({ name: ['a'] }).erros.name).toBe(M.obrigatorio);
  });
});
