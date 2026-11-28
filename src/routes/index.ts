// Registro explícito dos módulos de rota. Cada feature adiciona uma linha aqui
// (conflito trivial de merge esperado na Wave 5).
import type { Hono } from 'hono';
import type { Config } from '../config.js';
import type { Db } from '../db/index.js';
import type { AppEnv } from '../identity/guards.js';
import { registrarCancelamento } from '../cancelamento/routes.js';
import { registrarCheckin } from '../checkin/routes.js';
import { registrarEdicao } from '../events/edit/routes.js';
import { registrarEventos } from '../events/routes.js';
import { registrarIdentidade } from '../identity/routes.js';
import { registrarParceiros } from '../partner/routes.js';
import { registrarVitrine } from '../vitrine/routes.js';

export interface RouteDeps {
  config: Config;
  db: Db;
}

export function registrarRotas(app: Hono<AppEnv>, _deps: RouteDeps): void {
  registrarIdentidade(app); // F02
  registrarEventos(app); // F03
  registrarParceiros(app); // F08
  registrarCheckin(app); // F09
  registrarEdicao(app); // F05
  registrarVitrine(app); // F07
  registrarCancelamento(app); // F11
}
