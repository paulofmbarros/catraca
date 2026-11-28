// Páginas da vitrine, do evento e de Meus ingressos (F07). Todo texto passa pelo escape do JSX.
// Cada rótulo de dado é uma única sequência de texto (A19): `{`Local: ${x}`}`.
import { Layout, htmlResponse } from '../web/layout.js';
import type { SessionUser } from '../identity/session.js';
import type { Evento } from '../events/model.js';
import { formatarDataHora, formatarInicioIso, formatarReais } from '../events/format.js';
import { rotuloStatusIngresso } from '../tickets/model.js';
import type { Ingresso } from '../tickets/model.js';

const NO_STORE = { 'cache-control': 'no-store' };

export const MSG = {
  esgotado: 'Ingressos esgotados',
  cartaoInvalido: 'Número de cartão inválido',
  indisponivel: 'Evento indisponível',
  erroCompra: 'Não foi possível concluir a compra. Tente novamente',
  organizador: 'Contas de organizador não compram ingressos',
  semEventos: 'Nenhum evento à venda no momento',
  semIngressos: 'Você ainda não comprou ingressos',
} as const;

export interface EventoComVagas {
  evento: Evento;
  vagas: number;
}

const Data = ({ iso }: { iso: string }) => <time datetime={formatarInicioIso(iso)}>{formatarDataHora(iso)}</time>;

export function vitrinePage(user: SessionUser | null, itens: EventoComVagas[]): Response {
  return htmlResponse(
    <Layout title="Eventos" user={user}>
      <h1>Eventos</h1>
      {itens.length === 0 ? (
        <p>{MSG.semEventos}</p>
      ) : (
        <ul>
          {itens.map(({ evento, vagas }) => (
            <li>
              <a href={`/events/${evento.id}`}>{evento.name}</a>
              <p>
                <Data iso={evento.startsAt} />
              </p>
              <p>{`Local: ${evento.location}`}</p>
              <p>{`Preço: ${formatarReais(evento.priceCents)}`}</p>
              {vagas > 0 ? <p>{`Vagas disponíveis: ${vagas}`}</p> : <p>{MSG.esgotado}</p>}
            </li>
          ))}
        </ul>
      )}
    </Layout>,
    200,
    NO_STORE,
  );
}

export function eventoPage(
  user: SessionUser | null,
  evento: Evento,
  vagas: number,
  opcoes: { status?: number; erroCartao?: boolean } = {},
): Response {
  const organizador = user?.role === 'organizer';
  return htmlResponse(
    <Layout title={evento.name} user={user}>
      <h1>{evento.name}</h1>
      <p>
        <Data iso={evento.startsAt} />
      </p>
      <p>{`Local: ${evento.location}`}</p>
      <p>{`Preço: ${formatarReais(evento.priceCents)}`}</p>
      {vagas > 0 ? <p>{`Vagas disponíveis: ${vagas}`}</p> : null}
      {opcoes.erroCartao ? (
        <p class="field-error" role="alert">
          {MSG.cartaoInvalido}
        </p>
      ) : null}
      {organizador ? (
        <p>{MSG.organizador}</p>
      ) : vagas > 0 ? (
        <form method="post" action={`/events/${evento.id}/purchase`}>
          <label for="cardNumber">Número do cartão</label>
          <input id="cardNumber" name="cardNumber" type="text" inputmode="numeric" autocomplete="off" value="" />
          <p>
            <button type="submit">Comprar ingresso</button>
          </p>
        </form>
      ) : (
        <p>{MSG.esgotado}</p>
      )}
    </Layout>,
    opcoes.status ?? 200,
    NO_STORE,
  );
}

export function mensagemPage(user: SessionUser | null, status: number, titulo: string): Response {
  return htmlResponse(
    <Layout title={titulo} user={user}>
      <h1>{titulo}</h1>
    </Layout>,
    status,
    NO_STORE,
  );
}

export interface IngressoComEvento {
  ingresso: Ingresso;
  evento: Evento | null;
}

export function meusIngressosPage(user: SessionUser, itens: IngressoComEvento[]): Response {
  return htmlResponse(
    <Layout title="Meus ingressos" user={user}>
      <h1>Meus ingressos</h1>
      {itens.length === 0 ? (
        <p>{MSG.semIngressos}</p>
      ) : (
        <ul>
          {itens.map(({ ingresso, evento }) => (
            <li>
              <p>{`Evento: ${evento?.name ?? ''}`}</p>
              {evento ? (
                <p>
                  <Data iso={evento.startsAt} />
                </p>
              ) : null}
              <p>{`Status: ${rotuloStatusIngresso(ingresso.status)}`}</p>
              <p>{`Código: ${ingresso.code}`}</p>
            </li>
          ))}
        </ul>
      )}
    </Layout>,
    200,
    NO_STORE,
  );
}
