// Compra (F04): valida o corpo (sem banco), reserva a vaga e grava ingresso + pagamento pendente
// numa única transação BEGIN IMMEDIATE, toda síncrona. Consome INV-5 (`eventoVendavel`, F03).
import type { Db } from '../db/index.js';
import { eventoVendavel } from '../events/vendavel.js';
import { buscarEventoPorId } from '../events/repository.js';
import { normalizeEmail } from '../identity/users.js';
import { gerarCodigoIngresso, gerarIdIngresso } from './code.js';
import { CANAIS, INGRESSO_COLUNAS, ingressoDeLinha, type Canal, type Ingresso, type IngressoRow } from './model.js';
import { vagasDisponiveis } from './seats.js';

const TENTATIVAS_CODIGO = 5;
// Repete o formato do cadastro de F02 (a expressão de lá não é exportada); um teste garante a concordância.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CARTAO_RE = /^\d{16}$/;

export interface Comprador {
  email: unknown;
  /** Obrigatório no canal `vitrine`; ignorado em `api`. */
  participanteId?: string | null;
}

export interface OpcoesCompra {
  gerarId?: () => string;
  gerarCodigo?: () => string;
  agora?: () => Date;
}

export type CampoInvalido = 'email' | 'cartao';
export type ResultadoCompra =
  | { resultado: 'criado'; ingresso: Ingresso }
  | { resultado: 'invalid_request'; campos: CampoInvalido[] }
  | { resultado: 'event_not_available' }
  | { resultado: 'sold_out' };

/** Campos inválidos do corpo, na ordem `email`, `cartao`. Não toca no banco. */
export function validarCorpoCompra(comprador: Comprador, cartao: unknown): { campos: CampoInvalido[]; email: string } {
  const campos: CampoInvalido[] = [];
  const email = typeof comprador?.email === 'string' ? normalizeEmail(comprador.email) : '';
  if (typeof comprador?.email !== 'string' || email.length > 254 || !EMAIL_RE.test(email)) campos.push('email');
  if (typeof cartao !== 'string' || !CARTAO_RE.test(cartao)) campos.push('cartao');
  return { campos, email };
}

function colisao(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code ?? '';
  return code === 'SQLITE_CONSTRAINT_PRIMARYKEY' || code === 'SQLITE_CONSTRAINT_UNIQUE';
}

/**
 * Qualquer exceção (falha de gravação, SQLITE_BUSY esgotado, 5 colisões de código) significa
 * "erro interno, nada foi criado". Canal `vitrine` sem `participanteId` é erro de programação.
 */
export function comprar(
  db: Db,
  eventoId: string,
  comprador: Comprador,
  cartao: unknown,
  canal: Canal,
  opcoes: OpcoesCompra = {},
): ResultadoCompra {
  if (canal !== CANAIS.vitrine && canal !== CANAIS.api) throw new Error(`canal_invalido: ${String(canal)}`);
  if (canal === CANAIS.vitrine && !comprador?.participanteId) throw new Error('participante_obrigatorio_na_vitrine');

  const { campos, email } = validarCorpoCompra(comprador, cartao);
  if (campos.length > 0) return { resultado: 'invalid_request', campos };

  const gerarId = opcoes.gerarId ?? gerarIdIngresso;
  const gerarCodigo = opcoes.gerarCodigo ?? gerarCodigoIngresso;
  const participante = canal === CANAIS.vitrine ? (comprador.participanteId as string) : null;
  const final4 = (cartao as string).slice(-4);

  const reservar = db.transaction((): ResultadoCompra => {
    // Releitura sob o bloqueio de escrita: status, lotação e preço valem para esta reserva.
    const evento = buscarEventoPorId(db, eventoId);
    if (!evento || !eventoVendavel(evento)) return { resultado: 'event_not_available' };
    if (vagasDisponiveis(db, evento) <= 0) return { resultado: 'sold_out' };

    const agoraIso = opcoes.agora ? opcoes.agora().toISOString() : null;
    const insert = db.prepare(
      `INSERT INTO tickets (id, event_id, code, status, checked_in, price_paid_cents, channel, participant_id, buyer_email, created_at)
       VALUES (?, ?, ?, 'pending', 0, ?, ?, ?, ?, COALESCE(?, strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    );
    let id: string | null = null;
    for (let i = 0; i < TENTATIVAS_CODIGO && id === null; i++) {
      const candidato = gerarId();
      try {
        insert.run(candidato, evento.id, gerarCodigo(), evento.priceCents, canal, participante, email, agoraIso);
        id = candidato;
      } catch (err) {
        if (!colisao(err)) throw err;
      }
    }
    if (id === null) throw new Error('nao_foi_possivel_gerar_codigo_unico');

    db.prepare('INSERT INTO payments (ticket_id, card_last4) VALUES (?, ?)').run(id, final4);
    const row = db.prepare(`SELECT ${INGRESSO_COLUNAS} FROM tickets WHERE id = ?`).get(id) as IngressoRow;
    return { resultado: 'criado', ingresso: ingressoDeLinha(row) };
  });
  return reservar.immediate();
}
