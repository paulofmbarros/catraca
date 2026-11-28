// POST /organizer/events/:eventId/check-in. Ordem: área (F02) -> evento -> dono (F02) -> corpo.
import type { Hono } from 'hono';
import { buscarEventoPorId } from '../events/repository.js';
import { obterSecoes, renderizarSecoes } from '../events/sections.js';
import { gestaoPage } from '../events/views.js';
import { exigirDonoDoEvento, usuarioAtual, type AppEnv } from '../identity/guards.js';
import { definirResultado } from './estado.js';
import { validarCheckin } from './service.js';

export function registrarCheckin(app: Hono<AppEnv>): void {
  app.post('/organizer/events/:eventId/check-in', async (c) => {
    const db = c.get('db');
    const eventoId = c.req.param('eventId');
    const negado = exigirDonoDoEvento(c, buscarEventoPorId(db, eventoId));
    if (negado) return negado;
    const user = usuarioAtual(c)!;

    let bruto: unknown;
    try {
      bruto = (await c.req.parseBody({ all: true }))['code'];
    } catch {
      bruto = undefined;
    }
    const r = validarCheckin(db, eventoId, bruto);
    definirResultado(c, { ...r, digitado: typeof bruto === 'string' ? bruto.slice(0, 64) : '' });

    const evento = buscarEventoPorId(db, eventoId)!;
    const secoes = await renderizarSecoes({ c, db, user, evento }, await obterSecoes());
    return gestaoPage(user, evento, secoes, undefined, r.resultado === 'erro' ? 500 : 200);
  });
}
