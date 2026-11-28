// Ciclo e laço do worker (INV-8): agenda pagamentos novos e aplica os vencidos. Tudo síncrono;
// falha em um pagamento é isolada e tentada de novo no ciclo seguinte (sem contador de tentativas).
import type { Config } from '../../config.js';
import type { Db } from '../../db/index.js';
import { aplicarPagamento } from './apply.js';
import { agendarPagamentos, listarVencidos } from './repository.js';

export const INTERVALO_PADRAO_MS = 250;
const LOTE = 200;

export interface OpcoesCiclo {
  agora?: () => Date;
  rng?: () => number;
  escala?: number;
  log?: (msg: string) => void;
}

export interface ResumoCiclo {
  agendados: number;
  aplicados: { confirmado: number; recusado: number; descartado: number };
  falhas: number;
}

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function executarCiclo(db: Db, opcoes: OpcoesCiclo = {}): ResumoCiclo {
  const log = opcoes.log ?? ((m: string) => console.error(m));
  const resumo: ResumoCiclo = { agendados: 0, aplicados: { confirmado: 0, recusado: 0, descartado: 0 }, falhas: 0 };
  try {
    resumo.agendados = agendarPagamentos(db, { rng: opcoes.rng, escala: opcoes.escala, limite: LOTE }).agendados;
  } catch (e) {
    resumo.falhas++;
    log(`[gateway] erro ao agendar: ${msg(e)}`);
  }
  const agora = opcoes.agora ?? (() => new Date());
  let vencidos: string[] = [];
  try {
    vencidos = listarVencidos(db, agora().toISOString(), LOTE);
  } catch (e) {
    resumo.falhas++;
    log(`[gateway] erro ao listar vencidos: ${msg(e)}`);
  }
  for (const id of vencidos) {
    try {
      const r = aplicarPagamento(db, id, { agora });
      if (r.resultado === 'confirmado' || r.resultado === 'recusado' || r.resultado === 'descartado') resumo.aplicados[r.resultado]++;
    } catch (e) {
      resumo.falhas++;
      log(`[gateway] erro ao aplicar ${id}: ${msg(e)}`);
    }
  }
  return resumo;
}

export interface OpcoesWorker {
  config?: Config;
  intervaloMs?: number;
  log?: (msg: string) => void;
  agora?: () => Date;
  rng?: () => number;
}

/** Ciclo imediato (retomada) e depois a cada `intervaloMs`, sem reentrada. */
export function iniciarWorker(db: Db, opcoes: OpcoesWorker = {}): { parar(): void } {
  const escala = opcoes.config?.gatewayDelayScale ?? 1;
  let rodando = false;
  let parado = false;
  const ciclo = () => {
    if (rodando || parado) return;
    rodando = true;
    try {
      executarCiclo(db, { escala, log: opcoes.log, agora: opcoes.agora, rng: opcoes.rng });
    } catch (e) {
      (opcoes.log ?? ((m: string) => console.error(m)))(`[gateway] erro no ciclo: ${msg(e)}`);
    } finally {
      rodando = false;
    }
  };
  ciclo();
  const timer = setInterval(ciclo, opcoes.intervaloMs ?? INTERVALO_PADRAO_MS);
  return {
    parar() {
      parado = true;
      clearInterval(timer);
    },
  };
}
