// INV-7 (dono: F09): decisão de R10 na ordem fixa. Só `marcarCheckIn` (F04, INV-2) libera.
import type { Db } from '../db/index.js';
import { buscarEventoPorId } from '../events/repository.js';
import { STATUS_EVENTO } from '../events/model.js';
import { STATUS_INGRESSO } from '../tickets/model.js';
import { buscarIngressoPorCodigo } from '../tickets/repository.js';
import { marcarCheckIn } from '../tickets/transitions.js';
import { MENSAGENS_CHECKIN, normalizarCodigo, type ResultadoCheckin } from './mensagens.js';

export interface ResultadoValidacao {
  resultado: ResultadoCheckin;
  mensagem: string;
  ingressoId?: string;
}

const res = (resultado: ResultadoCheckin, ingressoId?: string): ResultadoValidacao => ({
  resultado,
  mensagem: MENSAGENS_CHECKIN[resultado],
  ...(ingressoId ? { ingressoId } : {}),
});

/** Avalia as quatro primeiras situações sobre leituras novas; `null` se nenhuma vale. */
function avaliarAntesDeMarcar(db: Db, eventoId: string, codigo: string): ResultadoValidacao | null {
  const ingresso = buscarIngressoPorCodigo(db, eventoId, codigo);
  if (!ingresso) return res('invalido');
  const evento = buscarEventoPorId(db, eventoId);
  if (!evento) return res('invalido');
  if (evento.status === STATUS_EVENTO.cancelled) return res('cancelado', ingresso.id);
  if (ingresso.status !== STATUS_INGRESSO.confirmed) return res('nao_confirmado', ingresso.id);
  if (ingresso.checkedIn) return res('ja_utilizado', ingresso.id);
  return null;
}

export function validarCheckin(db: Db, eventoId: string, codigoBruto: unknown): ResultadoValidacao {
  const codigo = normalizarCodigo(codigoBruto);
  if (codigo === '') return res('invalido');
  try {
    const antes = avaliarAntesDeMarcar(db, eventoId, codigo);
    if (antes) return antes;
    const ingresso = buscarIngressoPorCodigo(db, eventoId, codigo)!;
    if (marcarCheckIn(db, ingresso.id)) return res('liberado', ingresso.id);
    // Corrida (A11): refaz a decisão sobre leitura nova; nunca libera sem ter marcado.
    return avaliarAntesDeMarcar(db, eventoId, codigo) ?? res('erro', ingresso.id);
  } catch (err) {
    console.error('[checkin] falha ao registrar check-in:', (err as Error).message);
    return res('erro');
  }
}
