import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { setupDb, novoEvento } from '../tickets/helpers.js';

describe('lotação via HTTP', () => {
  it('rajada_30_via_http_5_aceitas_25_esgotadas', async () => {
    const { db } = setupDb();
    const app = createApp({ config: loadConfig({}), db });
    for (let rodada = 0; rodada < 3; rodada++) {
      const e = novoEvento(db, { capacity: 5 });
      const rs = await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          app.request(`http://localhost:3001/api/partner/events/${e}/purchases`, {
            method: 'POST',
            headers: { 'x-api-key': 'catraca-partner-dev-key', 'content-type': 'application/json' },
            body: JSON.stringify({ buyerEmail: `r${i}@example.com`, cardNumber: '4000000000000003' }),
          }),
        ),
      );
      const st = rs.map((r) => r.status);
      expect(st.filter((s) => s === 202)).toHaveLength(5);
      expect(st.filter((s) => s === 409)).toHaveLength(25);
      const row = db.prepare("SELECT count(*) n, count(DISTINCT code) d FROM tickets WHERE event_id=? AND status IN ('pending','confirmed')").get(e);
      expect(row).toEqual({ n: 5, d: 5 });
    }
  });
});
