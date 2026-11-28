// Identificadores de ingresso (F04, A6 e A10): sorteio criptográfico sem viés de módulo.
import { randomBytes } from 'node:crypto';

const ALFABETO_CODIGO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const ALFABETO_ID = 'abcdefghijklmnopqrstuvwxyz0123456789';

// 36 símbolos: bytes >= 252 (7 * 36) são rejeitados para não enviesar o módulo.
function sortear(alfabeto: string, tamanho: number): string {
  let out = '';
  while (out.length < tamanho) {
    for (const byte of randomBytes(16)) {
      if (byte < 252 && out.length < tamanho) out += alfabeto[byte % 36];
    }
  }
  return out;
}

/** 8 caracteres `A-Z0-9`. */
export function gerarCodigoIngresso(): string {
  return sortear(ALFABETO_CODIGO, 8);
}

/** `tkt_` + 8 caracteres `[a-z0-9]`. */
export function gerarIdIngresso(): string {
  return `tkt_${sortear(ALFABETO_ID, 8)}`;
}
