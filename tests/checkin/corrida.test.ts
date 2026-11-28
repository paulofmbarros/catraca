import { describe, expect, it, vi } from 'vitest';
import { buscarIngressoPorId } from '../../src/tickets/repository.js';
import { ingressoEm, novoEvento, setupDb } from '../tickets/helpers.js';

vi.mock('../../src/tickets/transitions.js', async (orig) => {
  const mod = await orig<typeof import('../../src/tickets/transitions.js')>();
  return {
    ...mod,
    marcarCheckIn: (db: any, id: string) => {
      // Estorno acontece entre a leitura e a marcação.
      db.prepare("UPDATE tickets SET status='refunded' WHERE id=?").run(id);
      return mod.marcarCheckIn(db, id);
    },
  };
});

describe('corrida', () => {
  it('corrida_com_estorno_reavalia', async () => {
    const { validarCheckin } = await import('../../src/checkin/service.js');
    const { db } = setupDb();
    const ev = novoEvento(db);
    const t = ingressoEm(db, ev, 'confirmed');
    const r = validarCheckin(db, ev, buscarIngressoPorId(db, t)!.code);
    expect(r.resultado).toBe('nao_confirmado');
    expect(buscarIngressoPorId(db, t)!.checkedIn).toBeFalsy();
  });
});
