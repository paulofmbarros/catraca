// F05: gravação atômica da edição de evento. Transação imediata externa; a lotação é delegada
// a `alterarLotacao` (F04, INV-1/R03), que aninhada vira SAVEPOINT. Qualquer recusa desfaz tudo.
import type { Db } from '../../db/index.js';
import { alterarLotacao } from '../../tickets/seats.js';
import type { ValorEvento } from '../validation.js';

export type ResultadoEdicao =
  | { ok: true }
  | { ok: false; motivo: 'cancelado' }
  | { ok: false; motivo: 'nao_encontrado' }
  | { ok: false; motivo: 'abaixo_das_ocupadas'; ocupadas: number };

class Recusa extends Error {
  constructor(readonly resultado: Exclude<ResultadoEdicao, { ok: true }>) {
    super('edição recusada');
  }
}

export function atualizarEvento(db: Db, eventoId: string, valor: ValorEvento): ResultadoEdicao {
  const tx = db.transaction((): ResultadoEdicao => {
    const atual = db.prepare('SELECT status, capacity FROM events WHERE id = ?').get(eventoId) as
      | { status: string; capacity: number }
      | undefined;
    if (!atual) throw new Recusa({ ok: false, motivo: 'nao_encontrado' });
    if (atual.status === 'cancelled') throw new Recusa({ ok: false, motivo: 'cancelado' });

    if (valor.capacity !== atual.capacity) {
      const r = alterarLotacao(db, eventoId, valor.capacity);
      if (!r.ok) {
        if (r.motivo === 'abaixo_das_ocupadas') throw new Recusa({ ok: false, motivo: 'abaixo_das_ocupadas', ocupadas: r.ocupadas });
        if (r.motivo === 'nao_encontrado') throw new Recusa({ ok: false, motivo: 'nao_encontrado' });
        if (r.motivo === 'evento_cancelado') throw new Recusa({ ok: false, motivo: 'cancelado' });
        throw new Error(`lotação recusada: ${r.motivo}`);
      }
    }

    const u = db
      .prepare("UPDATE events SET name = ?, starts_at = ?, location = ?, price_cents = ? WHERE id = ? AND status <> 'cancelled'")
      .run(valor.name, valor.startsAt, valor.location, valor.priceCents, eventoId);
    if (u.changes !== 1) throw new Recusa({ ok: false, motivo: 'cancelado' });
    return { ok: true };
  });
  try {
    return tx.immediate();
  } catch (e) {
    if (e instanceof Recusa) return e.resultado;
    throw e;
  }
}
