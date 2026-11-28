// Processo filho do teste de consistência: estorna os confirmados do evento, um a um.
import { openDb } from '../../src/db/index.js';
import { transicionarIngresso } from '../../src/tickets/transitions.js';

const [dbPath, eventoId] = process.argv.slice(2) as [string, string];
const db = openDb(dbPath);
const ids = (db.prepare("SELECT id FROM tickets WHERE event_id=? AND status='confirmed' ORDER BY rowid").all(eventoId) as { id: string }[]).map((r) => r.id);
process.stdout.write('pronto\n');
for (const id of ids) {
  transicionarIngresso(db, id, 'confirmed', 'refunded');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3);
}
process.stdout.write('fim\n');
db.close();
