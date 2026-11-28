import { Hono } from 'hono';
import type { Config } from './config.js';
import type { Db } from './db/index.js';
import {
  carregarSessao, checarOrigem, exigirChaveParceiro, exigirOrganizador, usuarioAtual, type AppEnv,
} from './identity/guards.js';
import { registrarRotas } from './routes/index.js';
import { paginaInicial } from './web/layout.js';

export interface AppDeps {
  config: Config;
  db: Db;
}

/**
 * Aplicação base. Ordem dos middlewares (F02): sessão -> origem -> chave de parceiro em
 * /api/partner/* -> guarda de organizador em /organizer/* -> rotas. Cada feature registra as
 * suas rotas em `src/routes/index.ts`.
 */
export function createApp({ config, db }: AppDeps) {
  const app = new Hono<AppEnv>();

  app.use('*', carregarSessao({ db, config }));
  app.use('*', checarOrigem);
  app.use('/api/partner/*', exigirChaveParceiro);
  app.use('/organizer/*', exigirOrganizador);

  app.get('/health', (c) => {
    db.prepare('SELECT 1').get();
    return c.json({ status: 'ok', gatewayMode: 'simulated' });
  });

  app.get('/', (c) => paginaInicial(usuarioAtual(c)));

  registrarRotas(app, { config, db });

  return app;
}
