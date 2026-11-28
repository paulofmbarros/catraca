// npm run gates: typecheck + testes automatizados (unitários e de integração contra banco
// temporário, incluindo o smoke do servidor). Sai com código != 0 se qualquer etapa falhar.
import { spawnSync } from 'node:child_process';
import { ROOT } from './lib.mjs';

const steps = [
  ['typecheck', ['npx', 'tsc', '--noEmit']],
  ['testes', ['npx', 'vitest', 'run']],
];

for (const [name, cmd] of steps) {
  console.log(`\n[gates] ${name}: ${cmd.join(' ')}`);
  const r = spawnSync(cmd[0], cmd.slice(1), { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`\n[gates] FALHOU em: ${name}`);
    process.exit(r.status ?? 1);
  }
}
console.log('\n[gates] todos os gates passaram.');
