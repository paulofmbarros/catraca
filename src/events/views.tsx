// Páginas do módulo de eventos (F03): lista, formulário de criação e gestão.
import type { Child } from 'hono/jsx';
import { Layout, htmlResponse } from '../web/layout.js';
import type { SessionUser } from '../identity/session.js';
import { formatarDataHora, formatarInicioIso, formatarReais } from './format.js';
import { rotuloStatus, type Evento } from './model.js';
import { CAMPOS_EVENTO, type CampoEvento, type ErrosEvento } from './validation.js';

export function listaEventosPage(user: SessionUser, eventos: Evento[]): Response {
  return htmlResponse(
    <Layout title="Meus eventos" user={user}>
      <h1>Meus eventos</h1>
      <p>
        <a href="/organizer/events/new">Novo evento</a>
      </p>
      {eventos.length === 0 ? (
        <p>Você ainda não tem eventos</p>
      ) : (
        <ul>
          {eventos.map((e) => (
            <li>
              <a href={`/organizer/events/${e.id}`}>{e.name}</a> · {formatarDataHora(e.startsAt)} · <span class="selo">{rotuloStatus(e.status)}</span>
            </li>
          ))}
        </ul>
      )}
    </Layout>,
  );
}

const ROTULOS_CAMPO: Record<CampoEvento, string> = {
  name: 'Nome',
  startsAt: 'Data e hora de início',
  location: 'Local',
  capacity: 'Lotação',
  price: 'Preço (R$)',
};

export type ValoresForm = Partial<Record<CampoEvento, string>>;

export function novoEventoPage(user: SessionUser, valores: ValoresForm, erros: ErrosEvento, status = 200): Response {
  return htmlResponse(
    <Layout title="Novo evento" user={user}>
      <h1>Novo evento</h1>
      <form method="post" action="/organizer/events">
        {CAMPOS_EVENTO.map((campo) => (
          <div>
            <label for={campo}>{ROTULOS_CAMPO[campo]}</label>
            <input id={campo} name={campo} type={campo === 'startsAt' ? 'datetime-local' : 'text'} value={valores[campo] ?? ''} />
            {erros[campo] ? <p class="field-error">{erros[campo]}</p> : null}
          </div>
        ))}
        <p>
          <button type="submit">Criar evento</button>
        </p>
      </form>
    </Layout>,
    status,
  );
}

export function gestaoPage(user: SessionUser, evento: Evento, secoes: Child[], mensagem?: string, status = 200): Response {
  return htmlResponse(
    <Layout title={evento.name} user={user}>
      <h1>{evento.name}</h1>
      {mensagem ? (
        <p role="alert" class="field-error">
          {mensagem}
        </p>
      ) : null}
      <p>
        Status: <span class="selo">{rotuloStatus(evento.status)}</span>
      </p>
      <p>
        Data: <time datetime={formatarInicioIso(evento.startsAt)}>{formatarDataHora(evento.startsAt)}</time>
      </p>
      <p>Local: {evento.location}</p>
      <p>Lotação: {String(evento.capacity)}</p>
      <p>Preço: {formatarReais(evento.priceCents)}</p>
      {evento.status === 'draft' ? (
        <form method="post" action={`/organizer/events/${evento.id}/publish`}>
          <button type="submit">Publicar</button>
        </form>
      ) : null}
      {secoes}
    </Layout>,
    status,
  );
}
