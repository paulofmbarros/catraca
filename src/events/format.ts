// Formatadores de apresentação (F03). Fuso fixo do produto: -03:00 (sem horário de verão).
const OFFSET_MS = -3 * 3600_000;
const p2 = (n: number) => String(n).padStart(2, '0');

/** Relógio de parede em -03:00 como Date em UTC (use só os getters UTC). */
function parede(startsAt: string): Date {
  const t = new Date(startsAt).getTime();
  if (Number.isNaN(t)) throw new Error(`instante inválido: ${startsAt}`);
  return new Date(t + OFFSET_MS);
}

/** 35000 -> `R$ 350,00`; 100000000 -> `R$ 1.000.000,00` (ponto de milhar, vírgula decimal, espaço comum). */
export function formatarReais(centavos: number): string {
  const inteiro = Math.trunc(centavos / 100);
  const frac = Math.abs(centavos % 100);
  const milhar = String(inteiro).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${milhar},${p2(frac)}`;
}

/** Instante UTC -> `dd/mm/aaaa hh:mm` em -03:00. */
export function formatarDataHora(startsAt: string): string {
  const d = parede(startsAt);
  return `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
}

/** Instante UTC -> ISO 8601 com deslocamento: `2026-12-05T21:00:00-03:00`. */
export function formatarInicioIso(startsAt: string): string {
  return parede(startsAt).toISOString().slice(0, 19) + '-03:00';
}

/** Instante UTC -> valor de `datetime-local` em -03:00 (`2026-12-05T21:00`). */
export function paraCampoDataHora(startsAt: string): string {
  return parede(startsAt).toISOString().slice(0, 16);
}
