// Ponto de importação do gateway simulado (F06, dono de INV-8).
export { BANDAS, respostaDoGateway, sortearAtrasoMs } from './outcomes.js';
export type { Banda, Resultado } from './outcomes.js';
export { agendarPagamentos, buscarPagamentoGateway, listarVencidos } from './repository.js';
export type { PagamentoGateway } from './repository.js';
export { aplicarPagamento } from './apply.js';
export type { ResultadoAplicacao } from './apply.js';
export { executarCiclo, iniciarWorker } from './worker.js';
export type { ResumoCiclo } from './worker.js';
