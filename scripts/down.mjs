// npm run down: encerra tudo o que o `up` iniciou e verifica que nada sobrou.
// Seguro quando não há nada rodando.
import { execFileSync } from 'node:child_process';
import { PID_FILE, healthy, isAlive, ports, readPid, removeFile, sleep } from './lib.mjs';

const pid = readPid();
if (pid && isAlive(pid)) {
  process.kill(pid, 'SIGTERM');
  const deadline = Date.now() + 5000;
  while (isAlive(pid) && Date.now() < deadline) await sleep(100);
  if (isAlive(pid)) process.kill(pid, 'SIGKILL');
  console.log(`[down] processo ${pid} encerrado.`);
} else {
  console.log('[down] nada em execução.');
}
removeFile(PID_FILE);

let problems = 0;

// Nenhuma porta do produto pode responder
const p = ports();
for (const n of p.unique) {
  if (await healthy(n, 800)) {
    console.error(`[down] a porta ${n} ainda responde.`);
    problems++;
  }
}

// Nenhum container do projeto (o produto não sobe containers, mas verificamos)
try {
  const out = execFileSync('docker', ['ps', '--filter', 'name=catraca', '--format', '{{.Names}}'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 10_000,
  }).trim();
  if (out) {
    console.error(`[down] containers do projeto ainda rodando: ${out.split('\n').join(', ')}`);
    problems++;
  }
} catch {
  // Docker ausente ou parado: não há container do projeto a verificar.
}

if (problems) process.exit(1);
console.log('[down] ok: nenhuma porta responde e nenhum container do projeto.');
