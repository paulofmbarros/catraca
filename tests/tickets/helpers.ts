import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach } from 'vitest';
import { openDb, type Db } from '../../src/db/index.js';
import { migrate } from '../../src/db/migrate.js';
import { seed } from '../../src/db/seed.js';
import { criarEvento, publicarEvento } from '../../src/events/repository.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

export function setupDb(): { db: Db; dbPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-tk-'));
  dirs.push(dir);
  const dbPath = path.join(dir, 't.db');
  const db = openDb(dbPath);
  migrate(db);
  seed(db);
  return { db, dbPath };
}

export const futuro = '2099-01-16T00:00:00.000Z';

export function novoEvento(db: Db, over: { capacity?: number; priceCents?: number; publicar?: boolean } = {}): string {
  const e = criarEvento(db, {
    organizerId: 'usr_orgA',
    name: 'Jazz',
    startsAt: futuro,
    location: 'Rua',
    capacity: over.capacity ?? 2,
    priceCents: over.priceCents ?? 10000,
  });
  if (over.publicar !== false) publicarEvento(db, e.id);
  return e.id;
}

let seq = 0;
/** INSERT direto (sem passar por `comprar`), para montar estados nos testes. */
export function inserirIngresso(
  db: Db,
  eventId: string,
  over: Partial<{ id: string; code: string; status: string; checked_in: number; price: number; channel: string; participant: string | null; email: string }> = {},
): string {
  seq++;
  const id = over.id ?? `tkt_t${String(seq).padStart(7, '0')}`;
  const code = over.code ?? `T${String(seq).padStart(7, '0')}`;
  db.prepare(
    `INSERT INTO tickets (id, event_id, code, status, checked_in, price_paid_cents, channel, participant_id, buyer_email)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, eventId, code, over.status ?? 'pending', over.checked_in ?? 0, over.price ?? 10000, over.channel ?? 'api', over.participant ?? null, over.email ?? 'x@y.com');
  return id;
}

/** Cria pendente e leva ao status pedido por UPDATE direto (gatilhos permitem pending->X). */
export function ingressoEm(db: Db, eventId: string, status: string): string {
  const id = inserirIngresso(db, eventId);
  if (status === 'refunded') {
    db.prepare("UPDATE tickets SET status='confirmed' WHERE id=?").run(id);
  }
  if (status !== 'pending') db.prepare('UPDATE tickets SET status=? WHERE id=?').run(status, id);
  return id;
}

export const erro = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    return (e as Error).message;
  }
  return 'sem erro';
};
