// Etapa pedida pela rota na requisição corrente, lida pela seção na mesma requisição.
import type { Context } from 'hono';

const etapas = new WeakMap<Request, 'confirmar'>();

export function definirEtapa(c: Context, etapa: 'confirmar'): void {
  etapas.set(c.req.raw, etapa);
}

export function etapaDaRequisicao(c: Context): 'confirmar' | undefined {
  return etapas.get(c.req.raw);
}
