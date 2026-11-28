// Guardas de acesso (F02). Único dono da INV-6: nenhuma outra feature compara `organizerId`
// com o usuário nem decide o texto de acesso negado; todas chamam as funções daqui.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { Config } from '../config.js';
import type { Db } from '../db/index.js';
import { errorPage } from '../web/layout.js';
import { SESSION_COOKIE, getSessionUser, type SessionUser } from './session.js';

export type AppEnv = {
  Variables: { user: SessionUser | null; db: Db; config: Config };
};

/** Primeiro middleware: injeta db/config e popula `user` a partir do cookie (não bloqueia). */
export function carregarSessao(deps: { db: Db; config: Config }): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    c.set('db', deps.db);
    c.set('config', deps.config);
    c.set('user', getSessionUser(deps.db, getCookie(c, SESSION_COOKIE)));
    await next();
  };
}

/** Identidade do usuário logado (id, nome, e-mail, papel) ou null para visitante. */
export function usuarioAtual(c: Context<AppEnv>): SessionUser | null {
  return c.get('user') ?? null;
}

/** Sem sessão: 302 /login. Organizador: 403. Participante: segue. */
export const exigirParticipante: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = usuarioAtual(c);
  if (!user) return c.redirect('/login', 302);
  if (user.role !== 'participant') return errorPage(user, 403, 'Acesso restrito a participantes');
  await next();
};

/** Sem sessão: 302 /login. Participante: 403. Organizador: segue. Já montado em /organizer/*. */
export const exigirOrganizador: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = usuarioAtual(c);
  if (!user) return c.redirect('/login', 302);
  if (user.role !== 'organizer') return errorPage(user, 403, 'Acesso restrito a organizadores');
  await next();
};

/**
 * INV-6. `null` se o usuário logado é organizador e dono do evento. Caso contrário devolve a
 * resposta 404 "Evento não encontrado", construída pela mesma função para "não é seu" e
 * "não existe" (corpo, status e cabeçalhos idênticos: sem canal de enumeração por id).
 */
export function exigirDonoDoEvento(
  c: Context<AppEnv>,
  evento: { organizerId: string } | null | undefined,
): Response | null {
  const user = usuarioAtual(c);
  if (user?.role === 'organizer' && evento && evento.organizerId === user.id) return null;
  return errorPage(user, 404, 'Evento não encontrado');
}

const sha256 = (s: string) => createHash('sha256').update(s).digest();

/** X-Api-Key ausente, vazia ou errada: 401 {"error":"unauthorized"}. Já montado em /api/partner/*. */
export const exigirChaveParceiro: MiddlewareHandler<AppEnv> = async (c, next) => {
  const recebida = c.req.header('x-api-key') ?? '';
  const esperada = c.get('config').partnerApiKey;
  if (!timingSafeEqual(sha256(recebida), sha256(esperada))) {
    return c.json({ error: 'unauthorized' }, 401);
  }
  await next();
};

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Anti-CSRF: em método não seguro, `Origin` presente de outro host que `Host` => 403. */
export const checarOrigem: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!METODOS_SEGUROS.has(c.req.method)) {
    const origin = c.req.header('origin');
    if (origin !== undefined) {
      let host: string | null = null;
      try {
        host = new URL(origin).host;
      } catch {
        host = null;
      }
      const esperado = c.req.header('host') ?? new URL(c.req.url).host;
      if (host !== esperado) return errorPage(c.get('user') ?? null, 403, 'Origem não permitida');
    }
  }
  await next();
};
