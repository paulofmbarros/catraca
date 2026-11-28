// F05: POST /organizer/events/:eventId/edit. Ordem: área (F02) -> carregar -> dono (F02) ->
// cancelado (403) -> R01 (F03) -> gravação atômica.
import type { Context, Hono } from 'hono';
import { exigirDonoDoEvento, usuarioAtual, type AppEnv } from '../../identity/guards.js';
import { buscarEventoPorId } from '../repository.js';
import { obterSecoes, renderizarSecoes } from '../sections.js';
import { CAMPOS_EVENTO, validarCamposEvento, type EntradaEvento, type ErrosEvento } from '../validation.js';
import { gestaoPage } from '../views.js';
import { atualizarEvento } from './atualizar.js';
import { guardarEstado } from './estado.js';

async function corpoDoForm(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  try {
    return await c.req.parseBody();
  } catch {
    return {};
  }
}

async function pagina(c: Context<AppEnv>, eventoId: string, status: number, estado?: { valores: Record<string, string>; erros: ErrosEvento }) {
  const db = c.get('db');
  const evento = buscarEventoPorId(db, eventoId);
  if (!evento) return exigirDonoDoEvento(c, null)!;
  if (estado) guardarEstado(c, estado);
  const user = usuarioAtual(c)!;
  const secoes = await renderizarSecoes({ c, db, user, evento }, await obterSecoes());
  return gestaoPage(user, evento, secoes, undefined, status);
}

export function registrarEdicao(app: Hono<AppEnv>): void {
  app.post('/organizer/events/:eventId/edit', async (c) => {
    const db = c.get('db');
    const id = c.req.param('eventId');
    const evento = buscarEventoPorId(db, id);
    const negado = exigirDonoDoEvento(c, evento);
    if (negado) return negado;
    if (evento!.status === 'cancelled') return pagina(c, id, 403);

    const body = await corpoDoForm(c);
    const entrada: EntradaEvento = Object.fromEntries(CAMPOS_EVENTO.map((k) => [k, body[k]]));
    const { valor, erros } = validarCamposEvento(entrada);
    const digitado = Object.fromEntries(CAMPOS_EVENTO.map((k) => [k, typeof body[k] === 'string' ? (body[k] as string) : '']));
    if (!valor) return pagina(c, id, 422, { valores: digitado, erros });

    const r = atualizarEvento(db, id, valor);
    if (r.ok) return c.redirect(`/organizer/events/${id}?edicao=ok`, 303);
    switch (r.motivo) {
      case 'abaixo_das_ocupadas':
        return pagina(c, id, 422, {
          valores: digitado,
          erros: { capacity: `A lotação não pode ser menor que as vagas ocupadas (${r.ocupadas})` },
        });
      case 'cancelado':
        return pagina(c, id, 403);
      default:
        return exigirDonoDoEvento(c, null)!;
    }
  });
}

