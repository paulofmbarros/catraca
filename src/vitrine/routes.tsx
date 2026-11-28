// Rotas da vitrine e da compra (F07). Só apresenta e encaminha: vendável é de F03 (INV-5),
// vagas/reserva/preço são de F04 (INV-1, INV-3), guarda de participante é de F02.
import type { Hono } from 'hono';
import { buscarEventoPorId } from '../events/repository.js';
import { eventoVendavel, listarEventosVendaveis } from '../events/vendavel.js';
import { exigirParticipante, usuarioAtual, type AppEnv } from '../identity/guards.js';
import { CANAIS } from '../tickets/model.js';
import { comprar, type ResultadoCompra } from '../tickets/purchase.js';
import { listarIngressosDoParticipante } from '../tickets/repository.js';
import { vagasDisponiveis } from '../tickets/seats.js';
import { MSG, eventoPage, mensagemPage, meusIngressosPage, vitrinePage } from './views.js';

export function registrarVitrine(app: Hono<AppEnv>): void {
  app.get('/', (c) => {
    const db = c.get('db');
    const itens = listarEventosVendaveis(db).map((evento) => ({ evento, vagas: vagasDisponiveis(db, evento) }));
    return vitrinePage(usuarioAtual(c), itens);
  });

  app.get('/events/:eventId', (c) => {
    const db = c.get('db');
    const user = usuarioAtual(c);
    const evento = buscarEventoPorId(db, c.req.param('eventId'));
    if (!evento || !eventoVendavel(evento)) return mensagemPage(user, 404, MSG.indisponivel);
    return eventoPage(user, evento, vagasDisponiveis(db, evento));
  });

  app.post('/events/:eventId/purchase', exigirParticipante, async (c) => {
    const db = c.get('db');
    const user = usuarioAtual(c)!;
    const eventoId = c.req.param('eventId');

    // Só `cardNumber` é lido; ausente, repetido ou não texto vira entrada inválida (A7).
    let cartao: unknown;
    try {
      const body = await c.req.parseBody({ all: true });
      cartao = body['cardNumber'];
    } catch {
      cartao = undefined;
    }

    let r: ResultadoCompra;
    try {
      r = comprar(db, eventoId, { email: user.email, participanteId: user.id }, cartao, CANAIS.vitrine);
    } catch {
      return mensagemPage(user, 500, MSG.erroCompra);
    }

    const recarregar = (status: number, erroCartao = false) => {
      const evento = buscarEventoPorId(db, eventoId);
      if (!evento) return mensagemPage(user, 404, MSG.indisponivel);
      return eventoPage(user, evento, vagasDisponiveis(db, evento), { status, erroCartao });
    };

    switch (r.resultado) {
      case 'criado':
        return c.redirect('/tickets', 303);
      case 'invalid_request':
        if (r.campos.includes('cartao')) return recarregar(422, true);
        return mensagemPage(user, 500, MSG.erroCompra);
      case 'event_not_available':
        return mensagemPage(user, 404, MSG.indisponivel);
      case 'sold_out':
        return recarregar(409);
    }
  });

  app.get('/tickets', exigirParticipante, (c) => {
    const db = c.get('db');
    const user = usuarioAtual(c)!;
    const itens = listarIngressosDoParticipante(db, user.id).map((ingresso) => ({
      ingresso,
      evento: buscarEventoPorId(db, ingresso.eventId),
    }));
    return meusIngressosPage(user, itens);
  });
}
