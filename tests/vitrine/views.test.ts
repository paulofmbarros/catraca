import { describe, expect, it } from 'vitest';
import type { Evento } from '../../src/events/model.js';
import { eventoPage, meusIngressosPage, vitrinePage } from '../../src/vitrine/views.js';

const ev = (over: Partial<Evento> = {}): Evento => ({
  id: 'evt_aaaaaaaa', organizerId: 'o', name: 'Jazz', startsAt: '2099-01-15T21:00:00.000Z', location: 'Rua',
  capacity: 2, priceCents: 10000, status: 'published', createdAt: '', publishedAt: '', cancelledAt: null, ...over,
});
const html = (r: Response) => r.text();

describe('views da vitrine', () => {
  it('escapa_nome_e_local_com_html', async () => {
    const h = await html(vitrinePage(null, [{ evento: ev({ name: '<script>x</script>', location: '<b>L</b>' }), vagas: 1 }]));
    expect(h).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(h).not.toContain('<script>x</script>');
    expect(h).not.toContain('<b>L</b>');
  });

  it('formata_data_preco_e_vagas', async () => {
    const h = await html(vitrinePage(null, [{ evento: ev(), vagas: 2 }]));
    expect(h).toContain('<time datetime="2099-01-15T18:00:00-03:00">15/01/2099 18:00</time>');
    expect(h).toContain('Preço: R$ 100,00');
    expect(h).toContain('Vagas disponíveis: 2');
  });

  it('campo_do_cartao_sempre_vazio', async () => {
    const h = await html(eventoPage(null, ev(), 2, { status: 422, erroCartao: true }));
    expect(h).toMatch(/name="cardNumber"[^>]*value=""/);
  });

  it('estados_vazios', async () => {
    expect(await html(vitrinePage(null, []))).toContain('Nenhum evento à venda no momento');
    const u = { id: 'u', name: 'N', email: 'e@x.com', role: 'participant' as const };
    expect(await html(meusIngressosPage(u, []))).toContain('Você ainda não comprou ingressos');
  });
});
