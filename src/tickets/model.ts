// Modelo do ingresso (F04): status, transições (INV-2), status que ocupam vaga (R05, INV-1)
// e mapeamento linha do banco -> Ingresso. Os gatilhos de `0004_tickets.sql` espelham as duas listas.
export const STATUS_INGRESSO = {
  pending: 'pending',
  confirmed: 'confirmed',
  declined: 'declined',
  cancelled: 'cancelled',
  refunded: 'refunded',
} as const;

export type StatusIngresso = (typeof STATUS_INGRESSO)[keyof typeof STATUS_INGRESSO];

export const TODOS_STATUS_INGRESSO: readonly StatusIngresso[] = Object.values(STATUS_INGRESSO);

const ROTULOS: Record<StatusIngresso, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

export function rotuloStatusIngresso(status: StatusIngresso): string {
  return ROTULOS[status];
}

/** Única definição de R05: só estes status ocupam vaga. */
export const STATUS_OCUPAM_VAGA: readonly StatusIngresso[] = [STATUS_INGRESSO.pending, STATUS_INGRESSO.confirmed];

/** Única lista de pares válidos de transição (INV-2). */
export const TRANSICOES_PERMITIDAS: readonly (readonly [StatusIngresso, StatusIngresso])[] = [
  ['pending', 'confirmed'],
  ['pending', 'declined'],
  ['pending', 'cancelled'],
  ['confirmed', 'refunded'],
];

export function transicaoPermitida(de: StatusIngresso, para: StatusIngresso): boolean {
  return TRANSICOES_PERMITIDAS.some(([d, p]) => d === de && p === para);
}

export const CANAIS = { vitrine: 'vitrine', api: 'api' } as const;
export type Canal = (typeof CANAIS)[keyof typeof CANAIS];

export interface Ingresso {
  id: string;
  eventId: string;
  code: string;
  status: StatusIngresso;
  checkedIn: boolean;
  pricePaidCents: number;
  channel: Canal;
  participantId: string | null;
  buyerEmail: string;
  createdAt: string;
}

export interface IngressoRow {
  id: string;
  event_id: string;
  code: string;
  status: StatusIngresso;
  checked_in: number;
  price_paid_cents: number;
  channel: Canal;
  participant_id: string | null;
  buyer_email: string;
  created_at: string;
}

/** Colunas lidas por todas as consultas de ingresso (mapeamento num só lugar). */
export const INGRESSO_COLUNAS =
  'id, event_id, code, status, checked_in, price_paid_cents, channel, participant_id, buyer_email, created_at';

export function ingressoDeLinha(r: IngressoRow): Ingresso {
  return {
    id: r.id,
    eventId: r.event_id,
    code: r.code,
    status: r.status,
    checkedIn: r.checked_in === 1,
    pricePaidCents: r.price_paid_cents,
    channel: r.channel,
    participantId: r.participant_id,
    buyerEmail: r.buyer_email,
    createdAt: r.created_at,
  };
}
