// Seed idempotente: 2 organizadores e 1 participante. Rodar de novo não falha, não duplica
// e não mexe em dados de venda. `RESET=1` descarta o arquivo do banco antes de recriar.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';
import { hashPassword } from '../lib/password.js';
import { openDb, type Db } from './index.js';
import { migrate } from './migrate.js';

export const SEED_USERS = [
  { id: 'usr_orgA', name: 'Organizador A', email: 'organizador.a@catraca.test', password: 'Organizador-A-1', role: 'organizer' },
  { id: 'usr_orgB', name: 'Organizador B', email: 'organizador.b@catraca.test', password: 'Organizador-B-1', role: 'organizer' },
  { id: 'usr_part', name: 'Participante Seed', email: 'participante@catraca.test', password: 'Participante-1', role: 'participant' },
] as const;

export function seed(db: Db): { created: number } {
  const exists = db.prepare('SELECT 1 FROM users WHERE email = ?');
  const insert = db.prepare(
    'INSERT INTO users (id, name, email, password_hash, role) VALUES (@id, @name, @email, @hash, @role)',
  );
  let created = 0;
  db.transaction(() => {
    for (const u of SEED_USERS) {
      if (exists.get(u.email)) continue;
      insert.run({ id: u.id, name: u.name, email: u.email, hash: hashPassword(u.password), role: u.role });
      created++;
    }
  })();
  return { created };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cfg = loadConfig();
  if (process.env.RESET === '1') {
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        fs.unlinkSync(cfg.dbPath + suffix);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      }
    }
  }
  const db = openDb(cfg.dbPath);
  const applied = migrate(db);
  const { created } = seed(db);
  db.close();
  console.log(`[seed] migrações aplicadas: ${applied.length}; contas criadas: ${created}`);
}
