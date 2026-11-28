// Resultado do check-in da requisição corrente, lido pela seção durante a mesma requisição.
import type { Context } from 'hono';
import type { ResultadoValidacao } from './service.js';

export interface EstadoCheckin extends ResultadoValidacao {
  /** Texto digitado (já cortado), devolvido ao campo quando não foi liberado. */
  digitado: string;
}

const estados = new WeakMap<Request, EstadoCheckin>();

export function definirResultado(c: Context, estado: EstadoCheckin): void {
  estados.set(c.req.raw, estado);
}

export function resultadoDaRequisicao(c: Context): EstadoCheckin | undefined {
  return estados.get(c.req.raw);
}
