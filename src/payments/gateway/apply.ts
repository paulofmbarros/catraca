// INV-8: único lugar que escreve `applied_at`. Aplica uma resposta vencida numa transação
// BEGIN IMMEDIATE: a transição de status (INV-2, de F04) e a marcação de aplicado commitam juntas.
// Nenhuma regra de status é decidida aqui: `ok: false` de F04 significa "resposta tardia, descartar".
import type { Db } from '../../db/index.js';
import type { StatusIngresso } from '../../tickets/model.js';
import { transicionarIngresso } from '../../tickets/transitions.js';

export type ResultadoAplicacao =
  | { resultado: 'confirmado' }
  | { resultado: 'recusado' }
  | { resultado: 'descartado'; statusAtual?: StatusIngresso }
  | { resultado: 'ja_aplicado' }
  | { resultado: 'nao_vencido' };

export interface OpcoesAplicacao {
  agora?: () => Date;
}

interface Linha {
  due_at: string | null;
  outcome: 'approved' | 'declined' | null;
  applied_at: string | null;
}

export function aplicarPagamento(db: Db, ticketId: string, opcoes: OpcoesAplicacao = {}): ResultadoAplicacao {
  const agoraIso = (opcoes.agora ? opcoes.agora() : new Date()).toISOString();
  const tx = db.transaction((): ResultadoAplicacao => {
    const p = db.prepare('SELECT due_at, outcome, applied_at FROM payments WHERE ticket_id = ?').get(ticketId) as Linha | undefined;
    if (!p || p.applied_at !== null) return { resultado: 'ja_aplicado' };
    if (p.due_at === null || p.outcome === null || p.due_at > agoraIso) return { resultado: 'nao_vencido' };

    const alvo: StatusIngresso = p.outcome === 'approved' ? 'confirmed' : 'declined';
    const t = transicionarIngresso(db, ticketId, 'pending', alvo);
    let resultado: ResultadoAplicacao;
    let aplicado: 'confirmed' | 'declined' | 'discarded';
    if (t.ok) {
      resultado = alvo === 'confirmed' ? { resultado: 'confirmado' } : { resultado: 'recusado' };
      aplicado = alvo;
    } else if (t.motivo === 'transicao_invalida') {
      throw new Error(`transição pending->${alvo} recusada por F04 (erro de programação)`);
    } else {
      resultado = t.motivo === 'status_divergente' ? { resultado: 'descartado', statusAtual: t.statusAtual } : { resultado: 'descartado' };
      aplicado = 'discarded';
    }
    const r = db
      .prepare('UPDATE payments SET applied_at = ?, applied_result = ? WHERE ticket_id = ? AND applied_at IS NULL')
      .run(agoraIso, aplicado, ticketId);
    if (r.changes !== 1) throw new Error('marcação de aplicado sem efeito');
    return resultado;
  });
  return tx.immediate();
}
