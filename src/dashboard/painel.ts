// Painel do evento (F10). Dono de INV-4: as definições dos seis números existem só aqui.
// F09 e F11 chamam `calcularPainel`; nunca contam confirmados, check-ins, receita ou estornados por conta própria.
import type { Db } from '../db/index.js';
import { buscarEventoPorId } from '../events/repository.js';
import { formatarReais } from '../events/format.js';
import { STATUS_INGRESSO } from '../tickets/model.js';
import { listarIngressosDoEvento } from '../tickets/repository.js';
import { vagasDisponiveis } from '../tickets/seats.js';

export interface Painel {
  /** `confirmed`, incluídos os que já têm check-in. */
  confirmados: number;
  /** `pending`. */
  pendentes: number;
  /** `confirmed` com check-in (nunca refunded, declined, cancelled ou pending). */
  checkins: number;
  /** Delegado a F04 (INV-1); 0 em evento cancelado. */
  vagasDisponiveis: number;
  /** Soma de `pricePaidCents` dos `confirmed` (INV-3; nunca o preço atual do evento). */
  receitaCentavos: number;
  /** `refunded`. */
  estornados: number;
}

export type ChaveMetrica = 'confirmados' | 'pendentes' | 'checkins' | 'vagas' | 'receita' | 'estornados';

/** Rótulos fixos, na ordem de exibição. */
export const PAINEL_ROTULOS: readonly { chave: ChaveMetrica; rotulo: string }[] = [
  { chave: 'confirmados', rotulo: 'Confirmados' },
  { chave: 'pendentes', rotulo: 'Pendentes' },
  { chave: 'checkins', rotulo: 'Check-ins' },
  { chave: 'vagas', rotulo: 'Vagas disponíveis' },
  { chave: 'receita', rotulo: 'Receita' },
  { chave: 'estornados', rotulo: 'Estornados' },
];

/** Valor já formatado de cada métrica (contagens inteiras; receita em reais). */
export function valoresDoPainel(p: Painel): Record<ChaveMetrica, string> {
  return {
    confirmados: String(p.confirmados),
    pendentes: String(p.pendentes),
    checkins: String(p.checkins),
    vagas: String(p.vagasDisponiveis),
    receita: formatarReais(p.receitaCentavos),
    estornados: String(p.estornados),
  };
}

/**
 * Seis números do evento, lidos de um único instante (transação de leitura adiada, snapshot WAL).
 * `null` se o evento não existe. Só lê: não escreve e não guarda estado.
 */
export function calcularPainel(db: Db, eventoId: string): Painel | null {
  return db.transaction((): Painel | null => {
    const evento = buscarEventoPorId(db, eventoId);
    if (!evento) return null;
    const p: Painel = { confirmados: 0, pendentes: 0, checkins: 0, vagasDisponiveis: 0, receitaCentavos: 0, estornados: 0 };
    for (const t of listarIngressosDoEvento(db, eventoId)) {
      if (t.status === STATUS_INGRESSO.confirmed) {
        p.confirmados++;
        p.receitaCentavos += t.pricePaidCents;
        if (t.checkedIn) p.checkins++;
      } else if (t.status === STATUS_INGRESSO.pending) p.pendentes++;
      else if (t.status === STATUS_INGRESSO.refunded) p.estornados++;
    }
    p.vagasDisponiveis = vagasDisponiveis(db, evento);
    return p;
  })();
}
