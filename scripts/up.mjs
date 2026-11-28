// npm run up: de um clone limpo, instala, migra, carrega a seed, sobe o produto em
// background e espera WEB e API responderem. Seguro de rodar duas vezes.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import {
  LOG_FILE, PID_FILE, ROOT, RUN_DIR, healthy, isAlive, ports, portInUse, readPid, removeFile, sleep,
} from './lib.mjs';

function fail(msg) {
  console.error(`[up] ${msg}`);
  process.exit(1);
}

let p;
try {
  p = ports();
} catch (err) {
  fail(err.message);
}

// 1. Já está no ar? (idempotente)
const existing = readPid();
if (existing && isAlive(existing)) {
  const ok = (await Promise.all(p.unique.map((n) => healthy(n)))).every(Boolean);
  if (ok) {
    console.log(`[up] já em execução (pid ${existing}).`);
    console.log(`[up] WEB http://localhost:${p.web}  API http://localhost:${p.api}`);
    process.exit(0);
  }
  fail(`processo ${existing} existe mas não responde; rode "npm run down" e tente de novo`);
}
removeFile(PID_FILE);

// 2. Dependências (só Node + Git; nada global)
if (!fs.existsSync(`${ROOT}/node_modules/better-sqlite3`)) {
  console.log('[up] instalando dependências...');
  const hasLock = fs.existsSync(`${ROOT}/package-lock.json`);
  execFileSync('npm', [hasLock ? 'ci' : 'install', '--no-audit', '--no-fund'], { cwd: ROOT, stdio: 'inherit' });
}

// 3. Porta ocupada = erro claro, sem deixar nada para trás
for (const n of p.unique) {
  if (await portInUse(n)) fail(`Porta ${n} em uso; defina APP_PORT`);
}

// 4. Migrações + seed (idempotente)
try {
  execFileSync(process.execPath, ['--import', 'tsx', 'src/db/seed.ts'], { cwd: ROOT, stdio: 'inherit' });
} catch {
  fail('falha ao migrar/semear o banco; nada foi iniciado');
}

// 5. Sobe o servidor em background
fs.mkdirSync(RUN_DIR, { recursive: true });
const log = fs.openSync(LOG_FILE, 'w');
const child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
  cwd: ROOT,
  detached: true,
  stdio: ['ignore', log, log],
  env: process.env,
});
child.unref();
fs.writeFileSync(PID_FILE, String(child.pid));

// 6. Espera WEB e API responderem
const deadline = Date.now() + 30_000;
let ready = false;
while (Date.now() < deadline) {
  if (!isAlive(child.pid)) break;
  const oks = await Promise.all(p.unique.map((n) => healthy(n)));
  if (oks.every(Boolean)) {
    ready = true;
    break;
  }
  await sleep(250);
}

if (!ready) {
  const tail = fs.readFileSync(LOG_FILE, 'utf8').trim().split('\n').slice(-5).join('\n');
  try {
    process.kill(child.pid, 'SIGKILL');
  } catch {}
  removeFile(PID_FILE);
  fail(`o produto não respondeu a tempo.\n${tail}`);
}

console.log(`[up] pronto (pid ${child.pid}).`);
console.log(`[up] WEB http://localhost:${p.web}`);
console.log(`[up] API http://localhost:${p.api}`);
console.log('[up] seed carregada; credenciais no README.');
