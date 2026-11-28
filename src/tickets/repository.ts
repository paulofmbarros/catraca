// Consultas de ingressos (F04). Só leitura; as escritas moram em purchase.ts e transitions.ts.
import type { Db } from '../db/index.js';
import { INGRESSO_COLUNAS, TODOS_STATUS_INGRESSO, ingressoDeLinha, type Ingresso, type IngressoRow, type StatusIngresso } from './model.js';

export function buscarIngressoPorId(db: Db, id: string): Ingresso | null {
  const row = db.prepare(`SELECT ${INGRESSO_COLUNAS} FROM tickets WHERE id = ?`).get(id) as IngressoRow | undefined;
  return row ? ingressoDeLinha(row) : null;
}

/** Igualdade exata, dentro do evento informado; código de outro evento não é achado. */
export function buscarIngressoPorCodigo(db: Db, eventoId: string, codigo: string): Ingresso | null {
  const row = db
    .prepare(`SELECT ${INGRESSO_COLUNAS} FROM tickets WHERE event_id = ? AND code = ?`)
    .get(eventoId, codigo) as IngressoRow | undefined;
  return row ? ingressoDeLinha(row) : null;
}

/** Mais recente primeiro; só canal `vitrine`. */
export function listarIngressosDoParticipante(db: Db, participanteId: string): Ingresso[] {
  const rows = db
    .prepare(
      `SELECT ${INGRESSO_COLUNAS} FROM tickets WHERE participant_id = ? AND channel = 'vitrine'
       ORDER BY created_at DESC, rowid DESC`,
    )
    .all(participanteId) as IngressoRow[];
  return rows.map(ingressoDeLinha);
}

/** Mais antigo primeiro. */
export function listarIngressosDoEvento(db: Db, eventoId: string): Ingresso[] {
  const rows = db
    .prepare(`SELECT ${INGRESSO_COLUNAS} FROM tickets WHERE event_id = ? ORDER BY created_at ASC, rowid ASC`)
    .all(eventoId) as IngressoRow[];
  return rows.map(ingressoDeLinha);
}

/** As 5 chaves de status sempre presentes (zero quando não há). */
export function contarIngressosPorStatus(db: Db, eventoId: string): Record<StatusIngresso, number> {
  const out = Object.fromEntries(TODOS_STATUS_INGRESSO.map((s) => [s, 0])) as Record<StatusIngresso, number>;
  const rows = db
    .prepare('SELECT status, count(*) AS n FROM tickets WHERE event_id = ? GROUP BY status')
    .all(eventoId) as { status: StatusIngresso; n: number }[];
  for (const r of rows) out[r.status] = r.n;
  return out;
}

export interface Pagamento {
  ticketId: string;
  cardLast4: string;
  createdAt: string;
}

export function buscarPagamentoDoIngresso(db: Db, ingressoId: string): Pagamento | null {
  const r = db
    .prepare('SELECT ticket_id, card_last4, created_at FROM payments WHERE ticket_id = ?')
    .get(ingressoId) as { ticket_id: string; card_last4: string; created_at: string } | undefined;
  return r ? { ticketId: r.ticket_id, cardLast4: r.card_last4, createdAt: r.created_at } : null;
}
