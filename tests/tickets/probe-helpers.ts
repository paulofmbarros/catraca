import { spawnSync } from 'node:child_process';
import path from 'node:path';

const PROBE = path.resolve('src/tickets/probe.ts');

export function sonda(dbPath: string, ...args: string[]): { codigo: number; stdout: string; json: any } {
  const r = spawnSync(process.execPath, ['--import', 'tsx', PROBE, ...args], {
    env: { ...process.env, DB_PATH: dbPath, NODE_ENV: 'test' },
    encoding: 'utf8',
    timeout: 120_000,
  });
  const linhas = r.stdout.trim().split('\n');
  return { codigo: r.status ?? -1, stdout: r.stdout, json: JSON.parse(linhas[linhas.length - 1] ?? 'null') };
}
