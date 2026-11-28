import { Hono } from 'hono';
import type { Config } from './config.js';
import type { Db } from './db/index.js';

export interface AppDeps {
  config: Config;
  db: Db;
}

/**
 * Aplicação base. Cada feature registra suas rotas em um arquivo próprio e é montada aqui
 * (F02 identidade, F03 eventos, ...). F01 entrega só o esqueleto e o healthcheck.
 */
export function createApp({ db }: AppDeps) {
  const app = new Hono();

  app.get('/health', (c) => {
    db.prepare('SELECT 1').get();
    return c.json({ status: 'ok', gatewayMode: 'simulated' });
  });

  app.get('/', (c) =>
    c.html(
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Catraca</title></head>` +
        `<body><h1>Catraca</h1><p>Ingressos para eventos pequenos.</p></body></html>`,
    ),
  );

  return app;
}
