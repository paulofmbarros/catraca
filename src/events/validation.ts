// Regra R01 (F03): validação dos campos do evento, reutilizável por F05 (edição).
// Parsers estritos, com aritmética de inteiros: nada de parseFloat nem `new Date(texto)`.
export const MSG_EVENTO = {
  obrigatorio: 'Campo obrigatório',
  passado: 'A data de início precisa estar no futuro',
  dataInvalida: 'Data e hora inválidas',
  lotacao: 'A lotação deve ser um número inteiro maior ou igual a 1',
  lotacaoMax: 'A lotação máxima é 100000',
  preco: 'O preço deve ser maior que zero',
  precoCasas: 'O preço deve ter no máximo 2 casas decimais',
  precoMax: 'O preço máximo é R$ 1.000.000,00',
  nomeMax: 'O nome deve ter no máximo 120 caracteres',
  localMax: 'O local deve ter no máximo 200 caracteres',
} as const;

export const CAMPOS_EVENTO = ['name', 'startsAt', 'location', 'capacity', 'price'] as const;
export type CampoEvento = (typeof CAMPOS_EVENTO)[number];
export type ErrosEvento = Partial<Record<CampoEvento, string>>;

export interface ValorEvento {
  name: string;
  /** Instante UTC ISO 8601 (`...Z`). */
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
}

export type EntradaEvento = Partial<Record<CampoEvento, unknown>>;

const LOTACAO_MAX = 100_000;
const PRECO_MAX_CENTAVOS = 100_000_000;
const OFFSET_PADRAO_MIN = -180;

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

const RE_DATA = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/;

/** Texto -> instante ISO UTC, ou null se ilegível/inexistente. Sem deslocamento = -03:00. */
export function parseInicio(entrada: string): string | null {
  const m = RE_DATA.exec(entrada);
  if (!m) return null;
  const [y, mo, d, h, mi] = [m[1], m[2], m[3], m[4], m[5]].map(Number) as [number, number, number, number, number];
  const s = m[6] ? Number(m[6]) : 0;
  if (h > 23 || mi > 59 || s > 59) return null;
  let offsetMin = OFFSET_PADRAO_MIN;
  const z = m[7];
  if (z === 'Z') offsetMin = 0;
  else if (z) {
    const sign = z[0] === '-' ? -1 : 1;
    const oh = Number(z.slice(1, 3));
    const om = Number(z.slice(4, 6));
    if (oh > 23 || om > 59) return null;
    offsetMin = sign * (oh * 60 + om);
  }
  const utc = Date.UTC(y, mo - 1, d, h, mi, s);
  const conferido = new Date(utc);
  if (conferido.getUTCFullYear() !== y || conferido.getUTCMonth() !== mo - 1 || conferido.getUTCDate() !== d) return null;
  return new Date(utc - offsetMin * 60_000).toISOString();
}

/** Texto em reais -> centavos, ou a mensagem de erro. */
export function parsePreco(entrada: string): { centavos: number } | { erro: string } {
  const m = /^(\d+)(?:[.,](\d+))?$/.exec(entrada);
  if (!m) return { erro: MSG_EVENTO.preco };
  const inteiro = m[1]!;
  const frac = m[2] ?? '';
  if (frac.length > 2) return { erro: MSG_EVENTO.precoCasas };
  if (inteiro.replace(/^0+/, '').length > 9) return { erro: MSG_EVENTO.precoMax };
  const centavos = Number(inteiro) * 100 + Number(frac.padEnd(2, '0'));
  if (centavos <= 0) return { erro: MSG_EVENTO.preco };
  if (centavos > PRECO_MAX_CENTAVOS) return { erro: MSG_EVENTO.precoMax };
  return { centavos };
}

/** R01 completo. Todos os campos inválidos de uma vez; `valor` só existe se não houver erro. */
export function validarCamposEvento(
  entrada: EntradaEvento,
  agora: Date = new Date(),
): { valor: ValorEvento | null; erros: ErrosEvento } {
  const erros: ErrosEvento = {};

  const name = texto(entrada.name);
  if (!name) erros.name = MSG_EVENTO.obrigatorio;
  else if (name.length > 120) erros.name = MSG_EVENTO.nomeMax;

  const location = texto(entrada.location);
  if (!location) erros.location = MSG_EVENTO.obrigatorio;
  else if (location.length > 200) erros.location = MSG_EVENTO.localMax;

  let startsAt = '';
  const inicio = texto(entrada.startsAt);
  if (!inicio) erros.startsAt = MSG_EVENTO.obrigatorio;
  else {
    const iso = parseInicio(inicio);
    if (!iso) erros.startsAt = MSG_EVENTO.dataInvalida;
    else if (new Date(iso).getTime() <= agora.getTime()) erros.startsAt = MSG_EVENTO.passado;
    else startsAt = iso;
  }

  let capacity = 0;
  const lot = texto(entrada.capacity);
  if (!lot) erros.capacity = MSG_EVENTO.obrigatorio;
  else if (!/^\d+$/.test(lot) || Number(lot) < 1) erros.capacity = MSG_EVENTO.lotacao;
  else if (Number(lot) > LOTACAO_MAX) erros.capacity = MSG_EVENTO.lotacaoMax;
  else capacity = Number(lot);

  let priceCents = 0;
  const preco = texto(entrada.price);
  if (!preco) erros.price = MSG_EVENTO.obrigatorio;
  else {
    const r = parsePreco(preco);
    if ('erro' in r) erros.price = r.erro;
    else priceCents = r.centavos;
  }

  if (Object.keys(erros).length > 0) return { valor: null, erros };
  return { valor: { name, startsAt, location, capacity, priceCents }, erros };
}
