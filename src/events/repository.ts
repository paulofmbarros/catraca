// Acesso a dados de eventos (F03). `organizer_id` vem sempre do chamador (sessão); o status
// inicial é sempre rascunho; toda mudança de status é um UPDATE condicional de uma instrução.
import { randomBytes } from 'node:crypto';
import type { Db } from '../db/index.js';
import { EVENTO_COLUNAS, STATUS_EVENTO, eventoDeLinha, type Evento, type EventoRow } from './model.js';

const ALFABETO = 'abcdefghijklmnopqrstuvwxyz0123456789';
const TENTATIVAS_ID = 5;

/** `evt_` + 8 caracteres [a-z0-9] aleatórios (criptográficos, sem viés de módulo). */
export function gerarIdEvento(): string {
  let sufixo = '';
  while (sufixo.length < 8) {
    for (const byte of randomBytes(16)) {
      if (byte < 252 && sufixo.length < 8) sufixo += ALFABETO[byte % 36];
    }
  }
  return `evt_${sufixo}`;
}

export interface NovoEvento {
  /** Sempre o id da sessão; nunca vem do formulário. */
  organizerId: string;
  name: string;
  /** Instante UTC ISO 8601 (`...Z`). */
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
}

function colisaoDeId(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code ?? '';
  return code === 'SQLITE_CONSTRAINT_PRIMARYKEY' || code === 'SQLITE_CONSTRAINT_UNIQUE';
}

/** Cria sempre em rascunho. Colisão de id: nova tentativa (até 5); depois, erro sem linha. */
export function criarEvento(db: Db, novo: NovoEvento, gerarId: () => string = gerarIdEvento): Evento {
  const insert = db.prepare(
    `INSERT INTO events (id, organizer_id, name, starts_at, location, capacity, price_cents, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (let i = 0; i < TENTATIVAS_ID; i++) {
    const id = gerarId();
    try {
      insert.run(id, novo.organizerId, novo.name, novo.startsAt, novo.location, novo.capacity, novo.priceCents, STATUS_EVENTO.draft);
    } catch (err) {
      if (colisaoDeId(err)) continue;
      throw err;
    }
    return buscarEventoPorId(db, id)!;
  }
  throw new Error(`não foi possível gerar um id de evento único após ${TENTATIVAS_ID} tentativas`);
}

/** Qualquer status. Nunca decide acesso (use `exigirDonoDoEvento`). */
export function buscarEventoPorId(db: Db, id: string): Evento | null {
  const row = db.prepare(`SELECT ${EVENTO_COLUNAS} FROM events WHERE id = ?`).get(id) as EventoRow | undefined;
  return row ? eventoDeLinha(row) : null;
}

/** Só os eventos do organizador informado (id da sessão), mais recentes primeiro. */
export function listarEventosDoOrganizador(db: Db, organizerId: string): Evento[] {
  const rows = db
    .prepare(`SELECT ${EVENTO_COLUNAS} FROM events WHERE organizer_id = ? ORDER BY created_at DESC, id DESC`)
    .all(organizerId) as EventoRow[];
  return rows.map(eventoDeLinha);
}

export type MotivoRecusaPublicacao = 'ja_publicado' | 'cancelado' | 'data_passada' | 'nao_encontrado';
export type ResultadoPublicacao = { ok: true } | { ok: false; motivo: MotivoRecusaPublicacao };

/**
 * Publica em uma única instrução condicional (`status = 'draft'` e início no futuro): de várias
 * chamadas simultâneas exatamente uma vence. Sem efeito => relê o estado para dizer o motivo.
 */
export function publicarEvento(db: Db, id: string, agora: Date = new Date()): ResultadoPublicacao {
  const agoraIso = agora.toISOString();
  const r = db
    .prepare(
      `UPDATE events SET status = 'published', published_at = ?
       WHERE id = ? AND status = 'draft' AND starts_at > ?`,
    )
    .run(agoraIso, id, agoraIso);
  if (r.changes === 1) return { ok: true };
  const atual = buscarEventoPorId(db, id);
  if (!atual) return { ok: false, motivo: 'nao_encontrado' };
  if (atual.status === STATUS_EVENTO.published) return { ok: false, motivo: 'ja_publicado' };
  if (atual.status === STATUS_EVENTO.cancelled) return { ok: false, motivo: 'cancelado' };
  return { ok: false, motivo: 'data_passada' };
}
