import { describe, expect, it } from 'vitest';
import { erro, ingressoEm, novoEvento, setupDb } from '../../tickets/helpers.js';
import { openDb } from '../../../src/db/index.js';
import { migrate } from '../../../src/db/migrate.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function pagamento(db: ReturnType<typeof setupDb>['db'], last4 = '0001') {
  const e = novoEvento(db, { capacity: 5 });
  const id = ingressoEm(db, e, 'pending');
  db.prepare('INSERT INTO payments (ticket_id, card_last4) VALUES (?, ?)').run(id, last4);
  return id;
}

describe('migração 0005', () => {
  it('colunas_novas_existem', () => {
    const { db } = setupDb();
    const cols = db.prepare("SELECT name, \"notnull\" nn FROM pragma_table_info('payments')").all() as { name: string; nn: number }[];
    for (const c of ['due_at', 'outcome', 'applied_at', 'applied_result']) {
      expect(cols.find((x) => x.name === c)?.nn).toBe(0);
    }
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name='ix_payments_a_aplicar'").get()).toBeTruthy();
  });

  it('pagamentos_de_f04_migram_sem_perda', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-mig-'));
    const db = openDb(path.join(dir, 't.db'));
    const antigas = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-migsrc-'));
    const origem = path.resolve('src/db/migrations');
    for (const f of fs.readdirSync(origem).filter((x) => x < '0005')) fs.copyFileSync(path.join(origem, f), path.join(antigas, f));
    migrate(db, antigas);
    db.prepare("INSERT INTO users (id, name, email, password_hash, role) VALUES ('usr_u1','U','a@b.com','x','organizer')").run();
    db.prepare("INSERT INTO events (id, organizer_id, name, starts_at, location, capacity, price_cents, status) VALUES ('evt_aaaa1','usr_u1','n','2099-01-01T00:00:00.000Z','l',2,100,'published')").run();
    db.prepare("INSERT INTO tickets (id, event_id, code, price_paid_cents, channel, buyer_email) VALUES ('tkt_aaaa1','evt_aaaa1','AAAAAAAA',100,'api','a@b.com')").run();
    db.prepare("INSERT INTO payments (ticket_id, card_last4) VALUES ('tkt_aaaa1','0001')").run();
    expect(migrate(db)).toEqual(['0005_gateway.sql']);
    const r = db.prepare('SELECT * FROM payments').get() as Record<string, unknown>;
    expect(r).toMatchObject({ ticket_id: 'tkt_aaaa1', card_last4: '0001', due_at: null, outcome: null, applied_at: null, applied_result: null });
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(antigas, { recursive: true, force: true });
  });

  it('aplicado_so_uma_vez', () => {
    const { db } = setupDb();
    const id = pagamento(db);
    db.prepare("UPDATE payments SET applied_at='2099-01-01T00:00:00.000Z', applied_result='confirmed' WHERE ticket_id=?").run(id);
    expect(erro(() => db.prepare("UPDATE payments SET applied_at='2099-01-02T00:00:00.000Z' WHERE ticket_id=?").run(id))).toContain('pagamento_ja_aplicado');
    expect(erro(() => db.prepare("UPDATE payments SET applied_result='declined' WHERE ticket_id=?").run(id))).toContain('pagamento_ja_aplicado');
  });

  it('agendamento_imutavel', () => {
    const { db } = setupDb();
    const id = pagamento(db);
    db.prepare("UPDATE payments SET due_at='2099-01-01T00:00:00.000Z', outcome='approved' WHERE ticket_id=?").run(id);
    expect(erro(() => db.prepare("UPDATE payments SET due_at='2099-01-02T00:00:00.000Z' WHERE ticket_id=?").run(id))).toContain('pagamento_agendamento_imutavel');
    expect(erro(() => db.prepare("UPDATE payments SET outcome='declined' WHERE ticket_id=?").run(id))).toContain('pagamento_agendamento_imutavel');
  });

  it('dominio_fechado', () => {
    const { db } = setupDb();
    const id = pagamento(db);
    expect(erro(() => db.prepare("UPDATE payments SET outcome='x' WHERE ticket_id=?").run(id))).toContain('pagamento_dominio_invalido');
    expect(erro(() => db.prepare("UPDATE payments SET applied_result='y' WHERE ticket_id=?").run(id))).toContain('pagamento_dominio_invalido');
  });
});
