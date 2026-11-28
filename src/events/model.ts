// Modelo do evento (F03): tipo, status e mapeamento linha do banco -> Evento.
export const STATUS_EVENTO = {
  draft: 'draft',
  published: 'published',
  cancelled: 'cancelled',
} as const;

export type StatusEvento = (typeof STATUS_EVENTO)[keyof typeof STATUS_EVENTO];

const ROTULOS: Record<StatusEvento, string> = {
  draft: 'Rascunho',
  published: 'Publicado',
  cancelled: 'Cancelado',
};

export function rotuloStatus(status: StatusEvento): string {
  return ROTULOS[status];
}

export interface Evento {
  id: string;
  organizerId: string;
  name: string;
  /** Instante UTC em ISO 8601 (`...Z`). */
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  status: StatusEvento;
  createdAt: string;
  publishedAt: string | null;
  cancelledAt: string | null;
}

export interface EventoRow {
  id: string;
  organizer_id: string;
  name: string;
  starts_at: string;
  location: string;
  capacity: number;
  price_cents: number;
  status: StatusEvento;
  created_at: string;
  published_at: string | null;
  cancelled_at: string | null;
}

/** Colunas lidas por todas as consultas de evento (mantém o mapeamento num só lugar). */
export const EVENTO_COLUNAS =
  'id, organizer_id, name, starts_at, location, capacity, price_cents, status, created_at, published_at, cancelled_at';

export function eventoDeLinha(r: EventoRow): Evento {
  return {
    id: r.id,
    organizerId: r.organizer_id,
    name: r.name,
    startsAt: r.starts_at,
    location: r.location,
    capacity: r.capacity,
    priceCents: r.price_cents,
    status: r.status,
    createdAt: r.created_at,
    publishedAt: r.published_at,
    cancelledAt: r.cancelled_at,
  };
}
