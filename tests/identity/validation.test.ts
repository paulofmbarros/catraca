import { describe, expect, it } from 'vitest';
import { MSG, normalizeEmail, validateRegistration } from '../../src/identity/users.js';

const ok = { name: 'Ana', email: 'ana@example.com', password: 'senha-12345' };

describe('validação do cadastro', () => {
  it('normaliza_email_minusculas_e_trim', () => {
    expect(normalizeEmail('  ANA@Ex.com ')).toBe('ana@ex.com');
    expect(validateRegistration({ ...ok, email: '  ANA@Ex.com ' }).value.email).toBe('ana@ex.com');
  });

  it('aceita dados válidos e faz trim do nome', () => {
    const r = validateRegistration({ ...ok, name: '  Ana  ' });
    expect(r.errors).toEqual({});
    expect(r.value.name).toBe('Ana');
  });

  it('rejeita_senha_com_7_caracteres e aceita 8', () => {
    expect(validateRegistration({ ...ok, password: '1234567' }).errors.password).toBe(MSG.passwordShort);
    expect(validateRegistration({ ...ok, password: '12345678' }).errors.password).toBeUndefined();
  });

  it('senha acima de 200 é rejeitada', () => {
    expect(validateRegistration({ ...ok, password: 'a'.repeat(201) }).errors.password).toBe(MSG.passwordLong);
    expect(validateRegistration({ ...ok, password: 'a'.repeat(200) }).errors.password).toBeUndefined();
  });

  it('rejeita_nome_vazio_e_nome_101', () => {
    expect(validateRegistration({ ...ok, name: '' }).errors.name).toBe(MSG.required);
    expect(validateRegistration({ ...ok, name: '   ' }).errors.name).toBe(MSG.required);
    expect(validateRegistration({ ...ok, name: 'a'.repeat(101) }).errors.name).toBe(MSG.nameLong);
    expect(validateRegistration({ ...ok, name: 'a'.repeat(100) }).errors.name).toBeUndefined();
  });

  it('rejeita_email_malformado', () => {
    for (const email of ['abc', 'a@b', 'a b@c.com', '@c.com']) {
      expect(validateRegistration({ ...ok, email }).errors.email).toBe(MSG.emailInvalid);
    }
    expect(validateRegistration({ ...ok, email: '' }).errors.email).toBe(MSG.required);
  });

  it('campos ausentes ou de tipo errado viram Campo obrigatório', () => {
    const r = validateRegistration({ name: undefined, email: 42, password: null });
    expect(r.errors).toEqual({ name: MSG.required, email: MSG.required, password: MSG.required });
  });
});
