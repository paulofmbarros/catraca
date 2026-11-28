// F05: estado da edição por requisição (valores digitados e erros) e formatação do preço.
import type { Context } from 'hono';
import type { ErrosEvento, CampoEvento } from '../validation.js';

export interface EstadoEdicao {
  valores: Partial<Record<CampoEvento, string>>;
  erros: ErrosEvento;
}

/** Indexado pelo Context da requisição: sem vazamento entre requisições. */
export const estadoEdicao = new WeakMap<object, EstadoEdicao>();

export function guardarEstado(c: Context, estado: EstadoEdicao): void {
  estadoEdicao.set(c, estado);
}

/** 10000 -> `100,00`; 5 -> `0,05`. */
export function centavosParaCampo(centavos: number): string {
  const reais = Math.floor(centavos / 100);
  const cents = String(centavos % 100).padStart(2, '0');
  return `${reais},${cents}`;
}
