import { describe, expect, it } from 'vitest';
import { buscarIngressoPorId } from '../../src/tickets/repository.js';
import { setup } from './helpers.js';

describe('concorrencia', () => {
  it('vinte_posts_simultaneos_um_liberado', async () => {
    const { checar, db, evento, confirmado, resultado } = await setup();
    const ev = evento();
    for (let rodada = 0; rodada < 3; rodada++) {
      const t = confirmado(ev);
      const rs = await Promise.all(Array.from({ length: 20 }, () => checar(ev, t.code).then((r) => r.text())));
      const out = rs.map((h) => resultado(h)![0]);
      expect(out.filter((x) => x === 'liberado')).toHaveLength(1);
      expect(out.filter((x) => x === 'ja_utilizado')).toHaveLength(19);
      expect(buscarIngressoPorId(db, t.id)!.checkedIn).toBeTruthy();
    }
  });
  it('codigos_distintos_nao_se_bloqueiam', async () => {
    const { checar, evento, confirmado, resultado } = await setup();
    const ev = evento();
    const ts = Array.from({ length: 10 }, () => confirmado(ev));
    const rs = await Promise.all(ts.map((t) => checar(ev, t.code).then((r) => r.text())));
    expect(rs.map((h) => resultado(h)![0]).filter((x) => x === 'liberado')).toHaveLength(10);
  });
});
