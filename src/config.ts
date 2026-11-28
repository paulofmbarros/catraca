// Configuração única do produto. Tudo por variável de ambiente, com padrões fixos.
import path from 'node:path';

export interface Config {
  appPort: number;
  webPort: number;
  apiPort: number;
  dbPath: string;
  partnerApiKey: string;
  gatewayMode: 'simulated';
  /** Fator de escala dos atrasos do gateway. Só vale com NODE_ENV=test (testes unitários). */
  gatewayDelayScale: number;
}

export const DEFAULT_APP_PORT = 3001;
export const DEFAULT_PARTNER_API_KEY = 'catraca-partner-dev-key';

function port(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error(`${name} inválida: "${value}" (use um inteiro entre 1 e 65535)`);
  }
  return n;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const appPort = port(env.APP_PORT, DEFAULT_APP_PORT, 'APP_PORT');
  const scale = env.NODE_ENV === 'test' && env.GATEWAY_DELAY_SCALE ? Number(env.GATEWAY_DELAY_SCALE) : 1;
  return {
    appPort,
    // WEB_PORT e API_PORT são opcionais; por padrão web e API compartilham APP_PORT.
    webPort: port(env.WEB_PORT, appPort, 'WEB_PORT'),
    apiPort: port(env.API_PORT, appPort, 'API_PORT'),
    dbPath: env.DB_PATH ? path.resolve(env.DB_PATH) : path.resolve('data', 'catraca.db'),
    partnerApiKey: env.PARTNER_API_KEY || DEFAULT_PARTNER_API_KEY,
    gatewayMode: 'simulated',
    gatewayDelayScale: Number.isFinite(scale) && scale > 0 ? scale : 1,
  };
}
