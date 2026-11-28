// INV-1 (dono: F04): vagas ocupadas, disponíveis e alteração de lotação. Única consulta que
// conta ocupadas; `comprar` e `alterarLotacao` a chamam sob o mesmo bloqueio (BEGIN IMMEDIATE).
import type { Db } from '../db/index.js';
import { STATUS_EVENTO, type StatusEvento } from '../events/model.js';
import { STATUS_OCUPAM_VAGA } from './model.js';

const MARCADORES = STATUS_OCUPAM_VAGA.map(() => '?').join(', ');

/** Ingressos `pending` + `confirmed` do evento (R05). 0 para evento sem ingressos ou inexistente. */
export function vagasOcupadas(db: Db, eventoId: string): number {
  const r = db
    .prepare(`SELECT count(*) AS n FROM tickets WHERE event_id = ? AND status IN (${MARCADORES})`)
    .get(eventoId, ...STATUS_OCUPAM_VAGA) as { n: number };
  return r.n;
}

/**
 * 0 se o evento está cancelado; senão `max(0, lotação − ocupadas)`. Fora de `comprar` e
 * `alterarLotacao` é uma leitura informativa; só a reserva dentro da transação é autoritativa.
 */
export function vagasDisponiveis(db: Db, evento: { id: string; capacity: number; status: StatusEvento }): number {
  if (evento.status === STATUS_EVENTO.cancelled) return 0;
  return Math.max(0, evento.capacity - vagasOcupadas(db, evento.id));
}

export type MotivoRecusaLotacao = 'nao_encontrado' | 'evento_cancelado' | 'lotacao_invalida' | 'abaixo_das_ocupadas';
export type ResultadoLotacao =
  | { ok: true; lotacao: number }
  | { ok: false; motivo: Exclude<MotivoRecusaLotacao, 'abaixo_das_ocupadas'> }
  | { ok: false; motivo: 'abaixo_das_ocupadas'; ocupadas: number };

/**
 * Altera só `capacity`, em transação imediata: relê o evento, recusa inexistente, cancelado,
 * lotação que não seja inteiro >= 1 e lotação menor que as ocupadas (R03).
 */
export function alterarLotacao(db: Db, eventoId: string, novaLotacao: number): ResultadoLotacao {
  const tx = db.transaction((): ResultadoLotacao => {
    const ev = db.prepare('SELECT status FROM events WHERE id = ?').get(eventoId) as { status: StatusEvento } | undefined;
    if (!ev) return { ok: false, motivo: 'nao_encontrado' };
    if (ev.status === STATUS_EVENTO.cancelled) return { ok: false, motivo: 'evento_cancelado' };
    if (typeof novaLotacao !== 'number' || !Number.isInteger(novaLotacao) || novaLotacao < 1) {
      return { ok: false, motivo: 'lotacao_invalida' };
    }
    const ocupadas = vagasOcupadas(db, eventoId);
    if (novaLotacao < ocupadas) return { ok: false, motivo: 'abaixo_das_ocupadas', ocupadas };
    const r = db.prepare("UPDATE events SET capacity = ? WHERE id = ? AND status <> 'cancelled'").run(novaLotacao, eventoId);
    if (r.changes !== 1) return { ok: false, motivo: 'evento_cancelado' };
    return { ok: true, lotacao: novaLotacao };
  });
  return tx.immediate();
}
