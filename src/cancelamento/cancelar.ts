// F11: fluxo de R11. Uma única transação BEGIN IMMEDIATE (mesma exclusão de `comprar`,
// `alterarLotacao` e `aplicarPagamento`): evento -> cancelado e cada ingresso confirmado -> estornado,
// pendente -> cancelado, sempre por `transicionarIngresso` (INV-2, de F04). Qualquer falha lança e
// a transação desfaz tudo. Não toca em `payments`: F06 descarta a resposta tardia (INV-8).
import type { Db } from '../db/index.js';
import { buscarEventoPorId } from '../events/repository.js';
import { STATUS_EVENTO } from '../events/model.js';
import { listarIngressosDoEvento } from '../tickets/repository.js';
import { transicionarIngresso } from '../tickets/transitions.js';

export type ResultadoCancelamento =
  | { ok: true; estornados: number; cancelados: number }
  | { ok: false; motivo: 'nao_encontrado' | 'rascunho' | 'ja_cancelado' };

export interface OpcoesCancelamento {
  /** Só para testes de falha no meio da transação. */
  aposTransicao?: (ingressoId: string) => void;
}

export function cancelarEvento(db: Db, eventoId: string, opcoes: OpcoesCancelamento = {}): ResultadoCancelamento {
  const tx = db.transaction((): ResultadoCancelamento => {
    const evento = buscarEventoPorId(db, eventoId);
    if (!evento) return { ok: false, motivo: 'nao_encontrado' };
    if (evento.status === STATUS_EVENTO.draft) return { ok: false, motivo: 'rascunho' };
    if (evento.status === STATUS_EVENTO.cancelled) return { ok: false, motivo: 'ja_cancelado' };

    const r = db
      .prepare("UPDATE events SET status = 'cancelled', cancelled_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND status = 'published'")
      .run(eventoId);
    if (r.changes !== 1) throw new Error('cancelamento_sem_efeito');

    let estornados = 0;
    let cancelados = 0;
    for (const ingresso of listarIngressosDoEvento(db, eventoId)) {
      if (ingresso.status !== 'confirmed' && ingresso.status !== 'pending') continue;
      const para = ingresso.status === 'confirmed' ? 'refunded' : 'cancelled';
      const t = transicionarIngresso(db, ingresso.id, ingresso.status, para);
      if (!t.ok) throw new Error(`transicao_recusada:${ingresso.id}:${t.motivo}`);
      if (para === 'refunded') estornados++;
      else cancelados++;
      opcoes.aposTransicao?.(ingresso.id);
    }
    return { ok: true, estornados, cancelados };
  });
  return tx.immediate();
}
