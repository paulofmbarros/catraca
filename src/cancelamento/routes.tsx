// POST /organizer/events/:eventId/cancel. Ordem: área (F02) -> evento -> dono (F02) -> status -> confirmação -> cancelamento.
import type { Context, Hono } from 'hono';
import { buscarEventoPorId } from '../events/repository.js';
import { obterSecoes, renderizarSecoes } from '../events/sections.js';
import { gestaoPage } from '../events/views.js';
import { exigirDonoDoEvento, usuarioAtual, type AppEnv } from '../identity/guards.js';
import { cancelarEvento } from './cancelar.js';
import { definirEtapa } from './estado.js';

export const MSG_CANCELAMENTO = {
  rascunho: 'Evento em rascunho não pode ser cancelado',
  jaCancelado: 'Evento já cancelado',
  falha: 'Não foi possível cancelar o evento. Tente novamente.',
} as const;

async function pagina(c: Context<AppEnv>, eventoId: string, status: number, mensagem?: string) {
  const db = c.get('db');
  const evento = buscarEventoPorId(db, eventoId);
  if (!evento) return exigirDonoDoEvento(c, null)!;
  const user = usuarioAtual(c)!;
  const secoes = await renderizarSecoes({ c, db, user, evento }, await obterSecoes());
  return gestaoPage(user, evento, secoes, mensagem, status);
}

export function registrarCancelamento(app: Hono<AppEnv>): void {
  app.post('/organizer/events/:eventId/cancel', async (c) => {
    const db = c.get('db');
    const id = c.req.param('eventId');
    const evento = buscarEventoPorId(db, id);
    const negado = exigirDonoDoEvento(c, evento);
    if (negado) return negado;
    if (evento!.status === 'draft') return pagina(c, id, 409, MSG_CANCELAMENTO.rascunho);
    if (evento!.status === 'cancelled') return pagina(c, id, 409, MSG_CANCELAMENTO.jaCancelado);

    let confirmar: unknown;
    try {
      confirmar = (await c.req.parseBody({ all: true }))['confirmar'];
    } catch {
      confirmar = undefined;
    }
    if (confirmar !== 'sim') {
      definirEtapa(c, 'confirmar');
      return pagina(c, id, 200);
    }

    try {
      const r = cancelarEvento(db, id);
      if (r.ok) return c.redirect(`/organizer/events/${id}`, 303);
      if (r.motivo === 'rascunho') return pagina(c, id, 409, MSG_CANCELAMENTO.rascunho);
      if (r.motivo === 'ja_cancelado') return pagina(c, id, 409, MSG_CANCELAMENTO.jaCancelado);
      return exigirDonoDoEvento(c, null)!;
    } catch (err) {
      console.error('[cancelamento] falha:', err);
      return pagina(c, id, 500, MSG_CANCELAMENTO.falha);
    }
  });
}
