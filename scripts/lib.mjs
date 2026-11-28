// Utilitários compartilhados por up/down (Node puro, sem dependências).
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RUN_DIR = path.join(ROOT, '.run');
export const PID_FILE = path.join(RUN_DIR, 'server.pid');
export const LOG_FILE = path.join(RUN_DIR, 'server.log');

export function ports(env = process.env) {
  const app = Number(env.APP_PORT || 3001);
  const web = Number(env.WEB_PORT || app);
  const api = Number(env.API_PORT || app);
  for (const [name, n] of [['APP_PORT', app], ['WEB_PORT', web], ['API_PORT', api]]) {
    if (!Number.isInteger(n) || n < 1 || n > 65535) {
      throw new Error(`${name} inválida: use um inteiro entre 1 e 65535`);
    }
  }
  return { app, web, api, unique: [...new Set([web, api])] };
}

export function readPid() {
  try {
    const pid = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

export function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

export function removeFile(file) {
  try {
    fs.unlinkSync(file);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

/** true se algo já escuta na porta. */
export function portInUse(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', (err) => resolve(err.code === 'EADDRINUSE'));
    probe.once('listening', () => probe.close(() => resolve(false)));
    probe.listen(port, '0.0.0.0');
  });
}

/** true se http://localhost:port/health responde 200. */
export async function healthy(port, timeoutMs = 1000) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    return res.ok;
  } catch {
    return false;
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
