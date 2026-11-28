import http from 'node:http';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDb } from './db/index.js';
import { migrate } from './db/migrate.js';
import { seed } from './db/seed.js';
import { iniciarWorker } from './payments/gateway/index.js';

export function listen(app: ReturnType<typeof createApp>, port: number): Promise<http.Server> {
  return new Promise((resolve, reject) => {
    const server = serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => resolve(server as http.Server));
    server.once('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') reject(new Error(`Porta ${port} em uso; defina APP_PORT`));
      else reject(err);
    });
  });
}

async function main() {
  const config = loadConfig();
  const db = openDb(config.dbPath);
  migrate(db);
  seed(db);
  const worker = iniciarWorker(db, { config });
  const app = createApp({ config, db });

  const ports = [...new Set([config.webPort, config.apiPort])];
  const servers: http.Server[] = [];
  for (const p of ports) servers.push(await listen(app, p));
  console.log(`[catraca] WEB http://localhost:${config.webPort}  API http://localhost:${config.apiPort}`);

  const shutdown = () => {
    worker.parar();
    for (const s of servers) s.close();
    db.close();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (process.argv[1] && process.argv[1].endsWith('server.ts')) {
  main().catch((err) => {
    console.error(`[catraca] ${err.message}`);
    process.exit(1);
  });
}
