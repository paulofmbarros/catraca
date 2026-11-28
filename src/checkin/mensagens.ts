// INV-7 (dono: F09): único lugar do texto das mensagens de check-in e da normalização do código.
export const MENSAGENS_CHECKIN = {
  invalido: 'Ingresso inválido para este evento',
  cancelado: 'Evento cancelado',
  nao_confirmado: 'Ingresso não confirmado',
  ja_utilizado: 'Ingresso já utilizado',
  liberado: 'Entrada liberada',
  erro: 'Não foi possível registrar o check-in. Tente novamente.',
} as const;

export type ResultadoCheckin = keyof typeof MENSAGENS_CHECKIN;

/** Remove todo espaço em branco e converte para maiúsculas. Entrada que não é texto vira ''. */
export function normalizarCodigo(bruto: unknown): string {
  if (typeof bruto !== 'string') return '';
  return bruto.replace(/\s+/g, '').toUpperCase();
}
