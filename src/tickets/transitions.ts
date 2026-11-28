// INV-2 (dono: F04): único ponto de mudança de status e de check-in. Cada função é UM `UPDATE`
// condicional ao estado atual, sem transação própria (F11 pode chamá-las dentro da sua).
import type { Db } from '../db/index.js';
import { transicaoPermitida, type StatusIngresso } from './model.js';

export { transicaoPermitida } from './model.js';

export type ResultadoTransicao =
  | { ok: true }
  | { ok: false; motivo: 'transicao_invalida' }
  | { ok: false; motivo: 'nao_encontrado' }
  | { ok: false; motivo: 'status_divergente'; statusAtual: StatusIngresso };

/**
 * `UPDATE ... WHERE id = ? AND status = <de>`: de N chamadas simultâneas sobre o mesmo ingresso
 * exatamente uma tem efeito. Par fora da tabela é recusado sem tocar no banco. Sem efeito =>
 * relê o ingresso só para informar o motivo (`status_divergente` descarta resposta tardia).
 */
export function transicionarIngresso(db: Db, ingressoId: string, de: StatusIngresso, para: StatusIngresso): ResultadoTransicao {
  if (!transicaoPermitida(de, para)) return { ok: false, motivo: 'transicao_invalida' };
  const r = db.prepare('UPDATE tickets SET status = ? WHERE id = ? AND status = ?').run(para, ingressoId, de);
  if (r.changes === 1) return { ok: true };
  const atual = db.prepare('SELECT status FROM tickets WHERE id = ?').get(ingressoId) as { status: StatusIngresso } | undefined;
  if (!atual) return { ok: false, motivo: 'nao_encontrado' };
  return { ok: false, motivo: 'status_divergente', statusAtual: atual.status };
}

/** `true` só quando ESTA chamada marcou (confirmado e ainda não usado). Não altera o status. */
export function marcarCheckIn(db: Db, ingressoId: string): boolean {
  const r = db
    .prepare("UPDATE tickets SET checked_in = 1 WHERE id = ? AND status = 'confirmed' AND checked_in = 0")
    .run(ingressoId);
  return r.changes === 1;
}
