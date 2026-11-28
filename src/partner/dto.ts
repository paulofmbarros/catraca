// Serialização do contrato fixo da API de parceiros (F08). Só estas chaves saem; nada de dados extras.
import type { Db } from '../db/index.js';
import type { Evento } from '../events/model.js';
import { formatarInicioIso } from '../events/format.js';
import type { Ingresso } from '../tickets/model.js';
import { vagasDisponiveis } from '../tickets/seats.js';

export interface EventoApi {
  id: string;
  name: string;
  startsAt: string;
  priceCents: number;
  availableSeats: number;
}

export interface IngressoApi {
  ticketId: string;
  code: string;
  eventId: string;
  status: string;
  checkedIn: boolean;
}

export interface IngressoCriadoApi {
  ticketId: string;
  code: string;
  status: string;
}

export function eventoParaApi(db: Db, evento: Evento): EventoApi {
  return {
    id: evento.id,
    name: evento.name,
    startsAt: formatarInicioIso(evento.startsAt),
    priceCents: evento.priceCents,
    availableSeats: vagasDisponiveis(db, evento),
  };
}

export function ingressoParaApi(ingresso: Ingresso): IngressoApi {
  return {
    ticketId: ingresso.id,
    code: ingresso.code,
    eventId: ingresso.eventId,
    status: ingresso.status,
    checkedIn: Boolean(ingresso.checkedIn),
  };
}

export function ingressoCriadoParaApi(ingresso: Ingresso): IngressoCriadoApi {
  return { ticketId: ingresso.id, code: ingresso.code, status: ingresso.status };
}
