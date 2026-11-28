// INV-5 (dono: F03): evento vendável = publicado e não cancelado. ÚNICA definição.
// Nenhuma outra feature escreve a própria condição de vendabilidade nem a própria listagem.
import type { Db } from '../db/index.js';
import { EVENTO_COLUNAS, STATUS_EVENTO, eventoDeLinha, type Evento, type EventoRow, type StatusEvento } from './model.js';

/** Único status que vende. Predicado e consulta derivam desta mesma constante. */
export const STATUS_VENDAVEL: StatusEvento = STATUS_EVENTO.published;

export function eventoVendavel(evento: Pick<Evento, 'status'>): boolean {
  return evento.status === STATUS_VENDAVEL;
}

/** Só eventos vendáveis, por início crescente e id. */
export function listarEventosVendaveis(db: Db): Evento[] {
  const rows = db
    .prepare(`SELECT ${EVENTO_COLUNAS} FROM events WHERE status = ? ORDER BY starts_at ASC, id ASC`)
    .all(STATUS_VENDAVEL) as EventoRow[];
  return rows.map(eventoDeLinha);
}
