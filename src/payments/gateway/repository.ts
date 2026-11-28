// Acesso a `payments` do gateway. Este arquivo é o único que escreve `due_at`/`outcome` (INV-8).
import type { Db } from '../../db/index.js';
import { respostaDoGateway, sortearAtrasoMs } from './outcomes.js';

export interface PagamentoGateway {
  ticketId: string;
  cardLast4: string;
  createdAt: string;
  dueAt: string | null;
  outcome: 'approved' | 'declined' | null;
  appliedAt: string | null;
  appliedResult: 'confirmed' | 'declined' | 'discarded' | null;
}

interface Linha {
  ticket_id: string;
  card_last4: string;
  created_at: string;
  due_at: string | null;
  outcome: PagamentoGateway['outcome'];
  applied_at: string | null;
  applied_result: PagamentoGateway['appliedResult'];
}

const deLinha = (r: Linha): PagamentoGateway => ({
  ticketId: r.ticket_id,
  cardLast4: r.card_last4,
  createdAt: r.created_at,
  dueAt: r.due_at,
  outcome: r.outcome,
  appliedAt: r.applied_at,
  appliedResult: r.applied_result,
});

export function buscarPagamentoGateway(db: Db, ticketId: string): PagamentoGateway | undefined {
  const r = db.prepare('SELECT * FROM payments WHERE ticket_id = ?').get(ticketId) as Linha | undefined;
  return r ? deLinha(r) : undefined;
}

export interface OpcoesAgendamento {
  rng?: () => number;
  escala?: number;
  limite?: number;
}

/**
 * Agenda por varredura os pagamentos sem vencimento: `due_at = created_at + atraso` (o atraso conta
 * desde a compra, não desde a varredura). `UPDATE ... WHERE due_at IS NULL` garante efeito único.
 */
export function agendarPagamentos(db: Db, opcoes: OpcoesAgendamento = {}): { agendados: number } {
  const pendentes = db
    .prepare('SELECT ticket_id, card_last4, created_at FROM payments WHERE due_at IS NULL AND applied_at IS NULL ORDER BY created_at LIMIT ?')
    .all(opcoes.limite ?? 200) as { ticket_id: string; card_last4: string; created_at: string }[];
  const upd = db.prepare('UPDATE payments SET due_at = ?, outcome = ? WHERE ticket_id = ? AND due_at IS NULL');
  let agendados = 0;
  for (const p of pendentes) {
    const { resultado, banda } = respostaDoGateway(p.card_last4);
    const atraso = sortearAtrasoMs(banda, { rng: opcoes.rng, escala: opcoes.escala });
    const due = new Date(Date.parse(p.created_at) + atraso).toISOString();
    if (upd.run(due, resultado, p.ticket_id).changes === 1) agendados++;
  }
  return { agendados };
}

/** Ids dos pagamentos agendados, não aplicados e com vencimento <= agora, por ordem de vencimento. */
export function listarVencidos(db: Db, agoraIso: string, limite = 200): string[] {
  return (
    db
      .prepare('SELECT ticket_id FROM payments WHERE applied_at IS NULL AND due_at IS NOT NULL AND due_at <= ? ORDER BY due_at LIMIT ?')
      .all(agoraIso, limite) as { ticket_id: string }[]
  ).map((r) => r.ticket_id);
}
