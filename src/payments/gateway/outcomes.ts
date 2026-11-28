// Tabela única do gateway simulado (brief): final do cartão -> resultado e banda de atraso.
// O agendamento (repository.ts) é o único chamador de `respostaDoGateway`.
export type Resultado = 'approved' | 'declined';
export type Banda = 'curta' | 'longa';

/** Limites em ms, inclusivos. Dentro das janelas do brief (2 a 5 s e 30 a 40 s) com 0,5 s de margem. */
export const BANDAS: Record<Banda, { minMs: number; maxMs: number }> = {
  curta: { minMs: 2000, maxMs: 4500 },
  longa: { minMs: 30500, maxMs: 39500 },
};

export function respostaDoGateway(final4: string): { resultado: Resultado; banda: Banda } {
  switch (final4) {
    case '0001':
      return { resultado: 'approved', banda: 'curta' };
    case '0003':
      return { resultado: 'approved', banda: 'longa' };
    case '0004':
      return { resultado: 'declined', banda: 'longa' };
    default: // 0002 e qualquer outro final
      return { resultado: 'declined', banda: 'curta' };
  }
}

export interface OpcoesSorteio {
  rng?: () => number;
  /** Só chega aqui vinda de `config.gatewayDelayScale` (que só difere de 1 com NODE_ENV=test). */
  escala?: number;
}

export function sortearAtrasoMs(banda: Banda, opcoes: OpcoesSorteio = {}): number {
  const { minMs, maxMs } = BANDAS[banda];
  const rng = opcoes.rng ?? Math.random;
  const bruto = minMs + Math.floor(rng() * (maxMs - minMs + 1));
  return Math.round(bruto * (opcoes.escala ?? 1));
}
