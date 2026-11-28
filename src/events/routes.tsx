// Rotas de eventos (F03). Ordem em toda rota por id: área (middleware de F02) -> carregar
// evento -> guarda de dono (F02) -> agir. `new` vem antes de `:eventId`.
import type { Context, Hono } from 'hono';
import { exigirDonoDoEvento, usuarioAtual, type AppEnv } from '../identity/guards.js';
import type { SessionUser } from '../identity/session.js';
import { buscarEventoPorId, criarEvento, listarEventosDoOrganizador, publicarEvento } from './repository.js';
import { obterSecoes, renderizarSecoes } from './sections.js';
import { CAMPOS_EVENTO, MSG_EVENTO, validarCamposEvento, type EntradaEvento } from './validation.js';
import { gestaoPage, listaEventosPage, novoEventoPage, type ValoresForm } from './views.js';
import type { Evento } from './model.js';

async function corpoDoForm(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  try {
    return await c.req.parseBody();
  } catch {
    return {};
  }
}

async function paginaDeGestao(c: Context<AppEnv>, user: SessionUser, evento: Evento, mensagem?: string, status = 200) {
  const secoes = await renderizarSecoes({ c, db: c.get('db'), user, evento }, await obterSecoes());
  return gestaoPage(user, evento, secoes, mensagem, status);
}

export function registrarEventos(app: Hono<AppEnv>): void {
  app.get('/organizer/events', (c) => {
    const user = usuarioAtual(c)!;
    // Filtra só pelo id da sessão; qualquer `organizerId` na consulta é ignorado.
    return listaEventosPage(user, listarEventosDoOrganizador(c.get('db'), user.id));
  });

  app.get('/organizer/events/new', (c) => novoEventoPage(usuarioAtual(c)!, {}, {}));

  app.post('/organizer/events', async (c) => {
    const user = usuarioAtual(c)!;
    const body = await corpoDoForm(c);
    // Campos extras (organizerId, status, id, priceCents) nunca são lidos.
    const entrada: EntradaEvento = Object.fromEntries(CAMPOS_EVENTO.map((k) => [k, body[k]]));
    const { valor, erros } = validarCamposEvento(entrada);
    if (!valor) {
      const digitado: ValoresForm = Object.fromEntries(
        CAMPOS_EVENTO.map((k) => [k, typeof body[k] === 'string' ? (body[k] as string) : '']),
      );
      return novoEventoPage(user, digitado, erros, 422);
    }
    const evento = criarEvento(c.get('db'), {
      organizerId: user.id,
      name: valor.name,
      startsAt: valor.startsAt,
      location: valor.location,
      capacity: valor.capacity,
      priceCents: valor.priceCents,
    });
    return c.redirect(`/organizer/events/${evento.id}`, 303);
  });

  app.get('/organizer/events/:eventId', async (c) => {
    const evento = buscarEventoPorId(c.get('db'), c.req.param('eventId'));
    const negado = exigirDonoDoEvento(c, evento);
    if (negado) return negado;
    return paginaDeGestao(c, usuarioAtual(c)!, evento!);
  });

  app.post('/organizer/events/:eventId/publish', async (c) => {
    const db = c.get('db');
    const id = c.req.param('eventId');
    const negado = exigirDonoDoEvento(c, buscarEventoPorId(db, id));
    if (negado) return negado;
    const user = usuarioAtual(c)!;

    const r = publicarEvento(db, id);
    if (r.ok) return c.redirect(`/organizer/events/${id}`, 303);

    const atual = buscarEventoPorId(db, id);
    if (!atual) return exigirDonoDoEvento(c, null)!;
    switch (r.motivo) {
      case 'ja_publicado':
        return paginaDeGestao(c, user, atual, 'Evento já publicado', 409);
      case 'cancelado':
        return paginaDeGestao(c, user, atual, 'Evento cancelado: não pode ser publicado', 409);
      case 'data_passada':
        return paginaDeGestao(c, user, atual, MSG_EVENTO.passado, 422);
      default:
        return exigirDonoDoEvento(c, null)!;
    }
  });
}
