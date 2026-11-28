import type { Db } from '../../../src/db/index.js';
import { comprar } from '../../../src/tickets/purchase.js';

export function comprarCom(db: Db, evento: string, final4: string, agora?: () => Date): string {
  const r = comprar(db, evento, { email: `x${Math.random().toString(36).slice(2)}@example.com` }, `400000000000${final4}`, 'api', { agora });
  if (r.resultado !== 'criado') throw new Error(r.resultado);
  // `comprar` só aceita relógio para o ingresso; o pagamento nasce com o relógio do banco.
  if (agora) db.prepare('UPDATE payments SET created_at = ? WHERE ticket_id = ?').run(agora().toISOString(), r.ingresso.id);
  return r.ingresso.id;
}
