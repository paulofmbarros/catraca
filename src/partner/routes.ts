// API de parceiros (F08): só tradução HTTP. A chave é de F02 (já montada em /api/partner/*),
// "à venda" é de F03 (INV-5), vagas e reserva são de F04 (INV-1). Nada aqui decide regra de domínio.
import type { Hono } from 'hono';
import type { AppEnv } from '../identity/guards.js';
import { listarEventosVendaveis } from '../events/vendavel.js';
import { comprar } from '../tickets/purchase.js';
import { buscarIngressoPorId } from '../tickets/repository.js';
import { eventoParaApi, ingressoCriadoParaApi, ingressoParaApi } from './dto.js';

const LIMITE_CORPO = 16 * 1024;

type Lido = { ok: true; corpo: Record<string, unknown> } | { ok: false };

async function lerCorpo(req: Request): Promise<Lido> {
  try {
    const texto = await req.text();
    if (texto.length === 0 || texto.length > LIMITE_CORPO) return { ok: false };
    const json: unknown = JSON.parse(texto);
    if (json === null || typeof json !== 'object' || Array.isArray(json)) return { ok: false };
    return { ok: true, corpo: json as Record<string, unknown> };
  } catch {
    return { ok: false };
  }
}

export function registrarParceiros(app: Hono<AppEnv>): void {
  app.get('/api/partner/events', (c) => {
    c.header('Cache-Control', 'no-store');
    const db = c.get('db');
    return c.json(listarEventosVendaveis(db).map((e) => eventoParaApi(db, e)));
  });

  app.post('/api/partner/events/:eventId/purchases', async (c) => {
    c.header('Cache-Control', 'no-store');
    const lido = await lerCorpo(c.req.raw);
    if (!lido.ok) return c.json({ error: 'invalid_request' }, 422);
    try {
      const r = comprar(c.get('db'), c.req.param('eventId'), { email: lido.corpo.buyerEmail }, lido.corpo.cardNumber, 'api');
      switch (r.resultado) {
        case 'criado':
          return c.json(ingressoCriadoParaApi(r.ingresso), 202);
        case 'invalid_request':
          return c.json({ error: 'invalid_request' }, 422);
        case 'event_not_available':
          return c.json({ error: 'event_not_available' }, 404);
        case 'sold_out':
          return c.json({ error: 'sold_out' }, 409);
      }
    } catch (err) {
      console.error('partner purchase failed:', err instanceof Error ? err.message : 'erro');
      return c.json({ error: 'internal_error' }, 500);
    }
  });

  app.get('/api/partner/tickets/:ticketId', (c) => {
    c.header('Cache-Control', 'no-store');
    const ingresso = buscarIngressoPorId(c.get('db'), c.req.param('ticketId'));
    if (!ingresso) return c.json({ error: 'ticket_not_found' }, 404);
    return c.json(ingressoParaApi(ingresso));
  });
}
