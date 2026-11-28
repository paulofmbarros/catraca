// Contas de usuário (F02): validação do cadastro, criação de participante e autenticação.
import { randomInt } from 'node:crypto';
import type { Db } from '../db/index.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import type { SessionUser } from './session.js';

export const MSG = {
  required: 'Campo obrigatório',
  emailInvalid: 'E-mail inválido',
  passwordShort: 'A senha deve ter pelo menos 8 caracteres',
  passwordLong: 'A senha deve ter no máximo 200 caracteres',
  nameLong: 'O nome deve ter no máximo 100 caracteres',
  emailTaken: 'Este e-mail já está cadastrado',
  badCredentials: 'E-mail ou senha incorretos',
} as const;

export interface RegistrationInput {
  name: string;
  email: string;
  password: string;
}
export type FieldErrors = Partial<Record<keyof RegistrationInput, string>>;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Normaliza (trim do nome, e-mail em minúsculas) e valida. `errors` vazio = válido. */
export function validateRegistration(raw: Partial<Record<keyof RegistrationInput, unknown>>): {
  value: RegistrationInput;
  errors: FieldErrors;
} {
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const value: RegistrationInput = {
    name: str(raw.name).trim(),
    email: normalizeEmail(str(raw.email)),
    password: str(raw.password),
  };
  const errors: FieldErrors = {};
  if (!value.name) errors.name = MSG.required;
  else if (value.name.length > 100) errors.name = MSG.nameLong;

  if (!value.email) errors.email = MSG.required;
  else if (value.email.length > 254 || !EMAIL_RE.test(value.email)) errors.email = MSG.emailInvalid;

  if (!value.password) errors.password = MSG.required;
  else if (value.password.length < 8) errors.password = MSG.passwordShort;
  else if (value.password.length > 200) errors.password = MSG.passwordLong;

  return { value, errors };
}

const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz';
function newUserId(): string {
  let s = 'usr_';
  for (let i = 0; i < 10; i++) s += BASE36[randomInt(BASE36.length)];
  return s;
}

/** Cria um participante (o papel nunca vem do cliente). `null` = e-mail já cadastrado. */
export function createParticipant(db: Db, input: RegistrationInput): SessionUser | null {
  const user: SessionUser = { id: newUserId(), name: input.name, email: input.email, role: 'participant' };
  try {
    db.prepare('INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)').run(
      user.id,
      user.name,
      user.email,
      hashPassword(input.password),
      user.role,
    );
  } catch (err) {
    if ((err as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') return null;
    throw err;
  }
  return user;
}

// Hash fictício: e-mail inexistente também paga o custo do scrypt (iguala o tempo de resposta).
const DUMMY_HASH = hashPassword('senha-fictícia-para-igualar-tempo');

/** Usuário se e-mail e senha conferem; `null` igual para e-mail inexistente e senha errada. */
export function authenticate(db: Db, email: string, password: string): SessionUser | null {
  const row = db
    .prepare('SELECT id, name, email, role, password_hash AS hash FROM users WHERE lower(email) = ?')
    .get(normalizeEmail(email)) as (SessionUser & { hash: string }) | undefined;
  const ok = verifyPassword(password, row?.hash ?? DUMMY_HASH);
  if (!row || !ok) return null;
  return { id: row.id, name: row.name, email: row.email, role: row.role };
}
