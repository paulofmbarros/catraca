// Processo filho dos testes de concorrência: roda ciclos até esvaziar os vencidos e imprime o resumo.
import { openDb } from '../../../src/db/index.js';
import { executarCiclo } from '../../../src/payments/gateway/worker.js';

const db = openDb(process.argv[2]!);
const futuro = () => new Date(Date.now() + 3_600_000);
const total = { confirmado: 0, recusado: 0, descartado: 0, falhas: 0 };
for (let i = 0; i < 5; i++) {
  const r = executarCiclo(db, { agora: futuro });
  total.confirmado += r.aplicados.confirmado;
  total.recusado += r.aplicados.recusado;
  total.descartado += r.aplicados.descartado;
  total.falhas += r.falhas;
}
console.log(JSON.stringify(total));
