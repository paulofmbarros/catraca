import { describe, expect, it } from 'vitest';
import { buscarIngressoPorId } from '../../src/tickets/repository.js';
import { ingressoEm, inserirIngresso } from '../tickets/helpers.js';
import { setup } from './helpers.js';

describe('check-in via HTTP', () => {
  it('secao_checkin_na_gestao', async () => {
    const { get, A, evento } = await setup();
    const ev = evento();
    const r = await get(`/organizer/events/${ev}`, A);
    const h = await r.text();
    expect(r.status).toBe(200);
    for (const t of ['Check-in', 'name="code"', 'Validar']) expect(h).toContain(t);
    expect(h).not.toContain('resultado-checkin');
  });

  it('post_libera_e_limpa_campo', async () => {
    const { checar, db, evento, confirmado, resultado } = await setup();
    const ev = evento();
    const t = confirmado(ev);
    const r = await checar(ev, t.code.toLowerCase());
    const h = await r.text();
    expect(r.status).toBe(200);
    expect(resultado(h)).toEqual(['liberado', 'Entrada liberada']);
    expect(h).toContain('value=""');
    expect(h).not.toContain(`value="${t.code}`);
    expect(buscarIngressoPorId(db, t.id)!.checkedIn).toBeTruthy();
    const h2 = await (await checar(ev, t.code)).text();
    expect(resultado(h2)).toEqual(['ja_utilizado', 'Ingresso já utilizado']);
    expect(h2).toContain(`value="${t.code}"`);
  });

  it('post_pendente_e_invalidos', async () => {
    const { checar, db, evento, resultado } = await setup();
    const ev = evento();
    const outro = evento();
    const pend = inserirIngresso(db, ev);
    const code = buscarIngressoPorId(db, pend)!.code;
    expect(resultado(await (await checar(ev, code)).text())).toEqual(['nao_confirmado', 'Ingresso não confirmado']);
    const o = buscarIngressoPorId(db, ingressoEm(db, outro, 'confirmed'))!.code;
    for (const c of ['ZZZZZZZZ', '', o]) expect(resultado(await (await checar(ev, c)).text())).toEqual(['invalido', 'Ingresso inválido para este evento']);
  });

  it('post_evento_cancelado', async () => {
    const { checar, db, evento, confirmado, resultado } = await setup();
    const ev = evento();
    const outro = evento();
    const t = confirmado(ev);
    const o = confirmado(outro);
    db.prepare("UPDATE events SET status='cancelled', cancelled_at=? WHERE id=?").run(new Date().toISOString(), ev);
    expect(resultado(await (await checar(ev, t.code)).text())).toEqual(['cancelado', 'Evento cancelado']);
    expect(resultado(await (await checar(ev, o.code)).text())![0]).toBe('invalido');
  });

  it('post_ingresso_da_api', async () => {
    const { checar, evento, confirmado, resultado } = await setup();
    const ev = evento();
    const t = confirmado(ev, { channel: 'api' });
    expect(resultado(await (await checar(ev, t.code)).text())![0]).toBe('liberado');
  });

  it('post_outro_organizador_404', async () => {
    const { checar, db, evento, confirmado, B } = await setup();
    const ev = evento();
    const t = confirmado(ev);
    const r = await checar(ev, t.code, B);
    const inexistente = await checar('evt_naoexiste', t.code, B);
    expect(r.status).toBe(404);
    expect(await r.text()).toBe(await inexistente.text());
    expect(buscarIngressoPorId(db, t.id)!.checkedIn).toBeFalsy();
  });

  it('post_participante_403_e_visitante_302', async () => {
    const { checar, db, evento, confirmado, P } = await setup();
    const ev = evento();
    const t = confirmado(ev);
    expect((await checar(ev, t.code, P)).status).toBe(403);
    const v = await checar(ev, t.code, '');
    expect(v.status).toBe(302);
    expect(v.headers.get('location')).toBe('/login');
    expect(buscarIngressoPorId(db, t.id)!.checkedIn).toBeFalsy();
  });

  it('post_origem_cruzada_403', async () => {
    const { checar, db, evento, confirmado } = await setup();
    const ev = evento();
    const t = confirmado(ev);
    expect((await checar(ev, t.code, undefined, { origin: 'http://evil.example' })).status).toBe(403);
    expect(buscarIngressoPorId(db, t.id)!.checkedIn).toBeFalsy();
  });

  it('post_corpo_hostil_nao_quebra', async () => {
    const { app, A, checar, evento, resultado } = await setup();
    const ev = evento();
    const url = `http://localhost:3001/organizer/events/${ev}/check-in`;
    const casos: RequestInit[] = [
      { headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: A }, body: 'x=1' },
      { headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: A }, body: 'code=A&code=B' },
      { headers: { 'content-type': 'application/json', cookie: A }, body: '{"code":"A"}' },
    ];
    for (const init of casos) {
      const r = await app.request(url, { method: 'POST', ...init });
      expect(r.status).toBe(200);
      expect(resultado(await r.text())![0]).toBe('invalido');
    }
    for (const c of ['A'.repeat(5000), '<script>alert(1)</script>']) {
      const r = await checar(ev, c);
      const h = await r.text();
      expect(r.status).toBe(200);
      expect(resultado(h)![0]).toBe('invalido');
      expect(h).not.toContain('<script>alert');
    }
  });

  it('post_falha_de_gravacao_500', async () => {
    const { checar, db, evento, confirmado, resultado } = await setup();
    const ev = evento();
    const t = confirmado(ev);
    db.exec(`CREATE TRIGGER t_falha BEFORE UPDATE OF checked_in ON tickets BEGIN SELECT RAISE(ABORT, 'falha'); END`);
    const r = await checar(ev, t.code);
    const h = await r.text();
    db.exec('DROP TRIGGER t_falha');
    expect(r.status).toBe(500);
    expect(resultado(h)![0]).toBe('erro');
    expect(h).not.toContain('Entrada liberada');
    expect(buscarIngressoPorId(db, t.id)!.checkedIn).toBeFalsy();
  });

  it('secao_e_unica_e_na_ordem', async () => {
    const { get, A, evento } = await setup();
    const h = await (await get(`/organizer/events/${evento()}`, A)).text();
    expect(h.match(/<h2>Check-in<\/h2>/g)).toHaveLength(1);
  });
});
