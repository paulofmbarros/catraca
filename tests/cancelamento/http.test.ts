import { describe, expect, it } from 'vitest';
import { setup } from '../checkin/helpers.js';
import { buscarEventoPorId } from '../../src/events/repository.js';
import { ingressoEm } from '../tickets/helpers.js';

const CONF = 'Confirmar cancelamento: esta ação não pode ser desfeita';
const statusEv = (db: Awaited<ReturnType<typeof setup>>['db'], id: string) => buscarEventoPorId(db, id)!.status;

describe('POST /organizer/events/:id/cancel', () => {
  it('secao_so_em_evento_publicado', async () => {
    const { get, evento, A } = await setup();
    const pub = evento();
    const rasc = evento('usr_orgA', false);
    const html = await (await get(`/organizer/events/${pub}`, A)).text();
    expect(html.match(/<button[^>]*>Cancelar evento<\/button>/g)).toHaveLength(1);
    expect(await (await get(`/organizer/events/${rasc}`, A)).text()).not.toContain('Cancelar evento');
  });

  it('etapa1_pede_confirmacao_sem_alterar', async () => {
    const { post, get, db, evento, A } = await setup();
    const ev = evento();
    for (const corpo of [{} as Record<string, string>, { confirmar: 'nao' }, { confirmar: '' }, { confirmar: 'SIM' }, { confirmar: '1' }]) {
      const r = await post(`/organizer/events/${ev}/cancel`, corpo, A);
      expect(r.status).toBe(200);
      expect(await r.text()).toContain(CONF);
      expect(statusEv(db, ev)).toBe('published');
    }
    expect((await get(`/organizer/events/${ev}/cancel`, A)).status).toBeGreaterThanOrEqual(404);
    expect(statusEv(db, ev)).toBe('published');
  });

  it('etapa2_cancela_e_redireciona', async () => {
    const { post, get, db, evento, A } = await setup();
    const ev = evento();
    const r = await post(`/organizer/events/${ev}/cancel`, { confirmar: 'sim' }, A);
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe(`/organizer/events/${ev}`);
    const html = await (await get(`/organizer/events/${ev}`, A)).text();
    expect(html).toContain('Cancelado');
    expect(html).not.toContain('>Publicar<');
    expect(html).not.toContain('>Cancelar evento<');
    expect(html).toContain('Evento cancelado: não pode ser editado');
    expect(statusEv(db, ev)).toBe('cancelled');
  });

  it('rascunho_e_ja_cancelado_409', async () => {
    const { post, db, evento, A } = await setup();
    const rasc = evento('usr_orgA', false);
    const r1 = await post(`/organizer/events/${rasc}/cancel`, { confirmar: 'sim' }, A);
    expect(r1.status).toBe(409);
    expect(await r1.text()).toContain('Evento em rascunho não pode ser cancelado');
    expect(statusEv(db, rasc)).toBe('draft');
    const ev = evento();
    await post(`/organizer/events/${ev}/cancel`, { confirmar: 'sim' }, A);
    const r2 = await post(`/organizer/events/${ev}/cancel`, { confirmar: 'sim' }, A);
    expect(r2.status).toBe(409);
    expect(await r2.text()).toContain('Evento já cancelado');
  });

  it('outro_organizador_404_identico', async () => {
    const { post, db, evento, A, B } = await setup();
    const ev = evento('usr_orgA');
    const r = await post(`/organizer/events/${ev}/cancel`, { confirmar: 'sim' }, B);
    const inex = await post('/organizer/events/evt_zzzzzzzz/cancel', { confirmar: 'sim' }, B);
    expect(r.status).toBe(404);
    expect(await r.text()).toBe(await inex.text());
    expect(statusEv(db, ev)).toBe('published');
    expect((await post(`/organizer/events/${ev}/cancel`, {}, B)).status).toBe(404);
    void A;
  });

  it('participante_403_visitante_302', async () => {
    const { post, db, evento, P } = await setup();
    const ev = evento();
    expect((await post(`/organizer/events/${ev}/cancel`, { confirmar: 'sim' }, P)).status).toBe(403);
    const v = await post(`/organizer/events/${ev}/cancel`, { confirmar: 'sim' });
    expect(v.status).toBe(302);
    expect(v.headers.get('location')).toContain('/login');
    expect(statusEv(db, ev)).toBe('published');
  });

  it('origem_cruzada_403', async () => {
    const { post, db, evento, A } = await setup();
    const ev = evento();
    const r = await post(`/organizer/events/${ev}/cancel`, { confirmar: 'sim' }, A, { origin: 'http://evil.example' });
    expect(r.status).toBe(403);
    expect(statusEv(db, ev)).toBe('published');
  });

  it('campos_forjados_ignorados', async () => {
    const { post, db, evento, A } = await setup();
    const ev = evento();
    const outro = evento();
    await post(`/organizer/events/${ev}/cancel`, { confirmar: 'sim', status: 'published', organizerId: 'usr_orgB', eventId: outro }, A);
    expect(statusEv(db, ev)).toBe('cancelled');
    expect(statusEv(db, outro)).toBe('published');
  });

  it('falha_interna_500', async () => {
    const { post, db, evento, A } = await setup();
    const ev = evento();
    const t = ingressoEm(db, ev, 'confirmed');
    db.exec("CREATE TRIGGER zz_falha BEFORE UPDATE OF status ON tickets WHEN NEW.status='refunded' BEGIN SELECT RAISE(ABORT,'falha'); END");
    const r = await post(`/organizer/events/${ev}/cancel`, { confirmar: 'sim' }, A);
    expect(r.status).toBe(500);
    expect(await r.text()).toContain('Não foi possível cancelar o evento. Tente novamente.');
    expect(statusEv(db, ev)).toBe('published');
    expect((db.prepare('SELECT status FROM tickets WHERE id=?').get(t) as { status: string }).status).toBe('confirmed');
  });

  it('painel_apos_cancelamento', async () => {
    const { post, get, db, evento, A } = await setup();
    const ev = evento();
    ingressoEm(db, ev, 'confirmed');
    ingressoEm(db, ev, 'pending');
    await post(`/organizer/events/${ev}/cancel`, { confirmar: 'sim' }, A);
    const html = await (await get(`/organizer/events/${ev}`, A)).text();
    for (const t of ['Confirmados: <strong>0', 'Pendentes: <strong>0', 'Check-ins: <strong>0', 'Estornados: <strong>1']) expect(html).toContain(t);
  });
});
