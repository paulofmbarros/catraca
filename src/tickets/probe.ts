// Sonda de linha de comando da F04 (A1): chama as funções reais do domínio contra o banco de
// `loadConfig()` e imprime UMA linha de JSON. Não registra rota e `up` não a executa.
// Rajadas: um processo do sistema operacional por chamada, largada sincronizada. Nunca imprime
// número de cartão.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';
import { openDb, type Db } from '../db/index.js';
import { buscarEventoPorId } from '../events/repository.js';
import { CANAIS, type Canal, type StatusIngresso } from './model.js';
import { comprar } from './purchase.js';
import {
  buscarIngressoPorCodigo,
  buscarIngressoPorId,
  buscarPagamentoDoIngresso,
  contarIngressosPorStatus,
  listarIngressosDoParticipante,
} from './repository.js';
import { alterarLotacao, vagasDisponiveis, vagasOcupadas } from './seats.js';
import { marcarCheckIn, transicionarIngresso } from './transitions.js';

const ARQUIVO = fileURLToPath(import.meta.url);

class ErroDeUso extends Error {}

function limpar(texto: string): string {
  return texto.replace(/\d{16}/g, '****');
}

function imprimir(obj: unknown): void {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function exigir(args: string[], n: number, uso: string): void {
  if (args.length < n) throw new ErroDeUso(`uso: probe ${uso}`);
}

function canalDe(valor: string | undefined): Canal {
  if (valor !== CANAIS.vitrine && valor !== CANAIS.api) throw new ErroDeUso('canal deve ser vitrine ou api');
  return valor;
}

// ---------- processos de rajada ----------

interface Resultado {
  ok: boolean;
  saida: Record<string, unknown>;
}

/** Lança `n` processos filhos, espera todos ficarem prontos (banco aberto) e libera juntos. */
function rajadaDeProcessos(argvs: string[][]): Promise<Resultado[]> {
  return new Promise((resolve) => {
    const filhos = argvs.map((argv) => spawn(process.execPath, [...process.execArgv, ARQUIVO, ...argv], { stdio: ['pipe', 'pipe', 'pipe'] }));
    const resultados: Resultado[] = new Array(filhos.length);
    let prontos = 0;
    let terminados = 0;
    const liberar = () => {
      for (const f of filhos) f.stdin.write('go\n');
    };
    const limite = setTimeout(() => {
      for (const f of filhos) f.kill('SIGKILL');
    }, 120_000);
    filhos.forEach((f, i) => {
      let out = '';
      let sinalizou = false;
      f.stdout.on('data', (d) => {
        out += d.toString();
        if (!sinalizou && out.includes('ready\n')) {
          sinalizou = true;
          out = out.replace('ready\n', '');
          if (++prontos === filhos.length) liberar();
        }
      });
      f.on('close', () => {
        const linha = out.trim().split('\n').pop() ?? '';
        try {
          resultados[i] = { ok: true, saida: JSON.parse(linha) };
        } catch {
          resultados[i] = { ok: false, saida: { erro: 'sem_saida' } };
        }
        if (++terminados === filhos.length) {
          clearTimeout(limite);
          resolve(resultados);
        }
      });
      f.on('error', () => {
        if (!sinalizou) {
          sinalizou = true;
          if (++prontos === filhos.length) liberar();
        }
      });
    });
  });
}

function esperarLargada(): Promise<void> {
  return new Promise((resolve) => {
    process.stdout.write('ready\n');
    process.stdin.once('data', () => resolve());
  });
}

async function trabalhador(db: Db, cmd: string, args: string[]): Promise<void> {
  await esperarLargada();
  let saida: unknown;
  try {
    if (cmd === '_comprar') {
      const [eventoId, email, cartao, canal] = args as [string, string, string, string];
      const t0 = performance.now();
      const r = comprar(db, eventoId, { email }, cartao, canalDe(canal));
      const ms = Math.round(performance.now() - t0);
      saida = r.resultado === 'criado' ? { resultado: 'criado', code: r.ingresso.code } : { resultado: r.resultado, ms };
    } else if (cmd === '_lotacao') {
      saida = alterarLotacao(db, args[0]!, Number(args[1]));
    } else if (cmd === '_cancelar') {
      const r = db
        .prepare("UPDATE events SET status = 'cancelled', cancelled_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND status = 'published'")
        .run(args[0]);
      saida = { cancelado: r.changes === 1 };
    } else if (cmd === '_checkin') {
      saida = { marcado: marcarCheckIn(db, args[0]!) };
    } else if (cmd === '_transicionar') {
      saida = transicionarIngresso(db, args[0]!, args[1] as StatusIngresso, args[2] as StatusIngresso);
    } else {
      saida = { erro: 'uso' };
    }
  } catch (err) {
    saida = { erro: 'excecao', mensagem: limpar((err as Error).message) };
  }
  imprimir(saida);
}

// ---------- subcomandos ----------

async function executar(db: Db, cmd: string, args: string[]): Promise<number> {
  switch (cmd) {
    case 'comprar': {
      exigir(args, 4, 'comprar <eventoId> <email> <cartao> <canal> [participanteId]');
      const [eventoId, email, cartao, canal, participanteId] = args as [string, string, string, string, string | undefined];
      const t0 = performance.now();
      const r = comprar(db, eventoId, { email, participanteId }, cartao, canalDe(canal));
      const ms = Math.round(performance.now() - t0);
      if (r.resultado === 'criado') {
        imprimir({ resultado: 'criado', ticketId: r.ingresso.id, code: r.ingresso.code, status: r.ingresso.status, ms });
      } else if (r.resultado === 'invalid_request') {
        imprimir({ resultado: 'invalid_request', campos: r.campos, ms });
      } else {
        imprimir({ resultado: r.resultado, ms });
      }
      return 0;
    }
    case 'vagas': {
      exigir(args, 1, 'vagas <eventoId>');
      const e = buscarEventoPorId(db, args[0]!);
      if (!e) {
        imprimir({ erro: 'nao_encontrado' });
        return 1;
      }
      imprimir({ eventId: e.id, capacity: e.capacity, status: e.status, ocupadas: vagasOcupadas(db, e.id), disponiveis: vagasDisponiveis(db, e) });
      return 0;
    }
    case 'lotacao': {
      exigir(args, 2, 'lotacao <eventoId> <n>');
      const r = alterarLotacao(db, args[0]!, Number(args[1]));
      imprimir(r);
      return 0;
    }
    case 'transicionar': {
      exigir(args, 3, 'transicionar <ticketId> <de> <para>');
      imprimir(transicionarIngresso(db, args[0]!, args[1] as StatusIngresso, args[2] as StatusIngresso));
      return 0;
    }
    case 'checkin': {
      exigir(args, 1, 'checkin <ticketId>');
      imprimir({ marcado: marcarCheckIn(db, args[0]!) });
      return 0;
    }
    case 'ingresso': {
      exigir(args, 1, 'ingresso <ticketId>');
      const t = buscarIngressoPorId(db, args[0]!);
      if (!t) {
        imprimir({ erro: 'nao_encontrado' });
        return 1;
      }
      imprimir({ ...t, cardLast4: buscarPagamentoDoIngresso(db, t.id)?.cardLast4 ?? null });
      return 0;
    }
    case 'por-codigo': {
      exigir(args, 2, 'por-codigo <eventoId> <codigo>');
      const t = buscarIngressoPorCodigo(db, args[0]!, args[1]!);
      if (!t) {
        imprimir({ erro: 'nao_encontrado' });
        return 1;
      }
      imprimir({ ...t, cardLast4: buscarPagamentoDoIngresso(db, t.id)?.cardLast4 ?? null });
      return 0;
    }
    case 'do-participante': {
      exigir(args, 1, 'do-participante <participanteId>');
      imprimir(listarIngressosDoParticipante(db, args[0]!));
      return 0;
    }
    case 'contar': {
      exigir(args, 1, 'contar <eventoId>');
      imprimir(contarIngressosPorStatus(db, args[0]!));
      return 0;
    }
    case 'rajada': {
      exigir(args, 2, 'rajada <eventoId> <n> [--lotacao <m>] [--cancelar]');
      const eventoId = args[0]!;
      const n = Number(args[1]);
      if (!Number.isInteger(n) || n < 1 || n > 500) throw new ErroDeUso('n deve ser inteiro entre 1 e 500');
      const iLot = args.indexOf('--lotacao');
      const lotacao = iLot >= 0 ? Number(args[iLot + 1]) : null;
      if (lotacao !== null && !Number.isInteger(lotacao)) throw new ErroDeUso('--lotacao exige um inteiro');
      const cancelar = args.includes('--cancelar');

      const argvs: string[][] = [];
      for (let i = 0; i < n; i++) argvs.push(['_comprar', eventoId, `carga${i}@example.com`, '4000000000000003', 'api']);
      if (lotacao !== null) argvs.push(['_lotacao', eventoId, String(lotacao)]);
      if (cancelar) argvs.push(['_cancelar', eventoId]);
      const rs = await rajadaDeProcessos(argvs);

      const cont = { criado: 0, sold_out: 0, event_not_available: 0, invalid_request: 0, outros: 0 };
      for (const r of rs.slice(0, n)) {
        const k = r.saida.resultado as keyof typeof cont | undefined;
        if (r.ok && k && k in cont && k !== 'outros') cont[k]++;
        else cont.outros++;
      }
      let lotacaoAceita: boolean | null = null;
      let cancelado: boolean | null = null;
      let extra = n;
      if (lotacao !== null) {
        const r = rs[extra++]!;
        if (r.ok && typeof r.saida.ok === 'boolean') lotacaoAceita = r.saida.ok;
        else cont.outros++;
      }
      if (cancelar) {
        const r = rs[extra++]!;
        if (r.ok && typeof r.saida.cancelado === 'boolean') cancelado = r.saida.cancelado;
        else cont.outros++;
      }
      const distintos = db.prepare('SELECT count(DISTINCT code) AS d FROM tickets WHERE event_id = ?').get(eventoId) as { d: number };
      imprimir({
        ...cont,
        ocupadas: vagasOcupadas(db, eventoId),
        lotacaoFinal: buscarEventoPorId(db, eventoId)?.capacity ?? 0,
        lotacaoAceita,
        cancelado,
        codigosDistintos: distintos.d,
      });
      return 0;
    }
    case 'checkin-rajada': {
      exigir(args, 2, 'checkin-rajada <ticketId> <n>');
      const n = Number(args[1]);
      if (!Number.isInteger(n) || n < 1 || n > 500) throw new ErroDeUso('n deve ser inteiro entre 1 e 500');
      const rs = await rajadaDeProcessos(Array.from({ length: n }, () => ['_checkin', args[0]!]));
      const marcados = rs.filter((r) => r.ok && r.saida.marcado === true).length;
      imprimir({ marcados, naoMarcados: n - marcados });
      return 0;
    }
    case 'disputa-transicao': {
      exigir(args, 3, 'disputa-transicao <ticketId> <de> <para1,para2,...>');
      const destinos = args[2]!.split(',').filter(Boolean);
      if (destinos.length === 0) throw new ErroDeUso('informe ao menos um destino');
      const rs = await rajadaDeProcessos(destinos.map((p) => ['_transicionar', args[0]!, args[1]!, p]));
      const resultados = rs.map((r, i) => ({
        para: destinos[i],
        ok: r.ok && r.saida.ok === true,
        ...(r.saida.ok === true ? {} : { motivo: (r.saida.motivo as string | undefined) ?? (r.saida.erro as string | undefined) ?? 'desconhecido' }),
      }));
      imprimir({ resultados, statusFinal: buscarIngressoPorId(db, args[0]!)?.status ?? null });
      return 0;
    }
    default:
      throw new ErroDeUso(`subcomando desconhecido: ${cmd ?? '(nenhum)'}`);
  }
}

async function main(): Promise<void> {
  const [cmd = '', ...args] = process.argv.slice(2);
  let db: Db | null = null;
  let codigo = 0;
  try {
    db = openDb(loadConfig().dbPath);
    if (cmd.startsWith('_')) await trabalhador(db, cmd, args);
    else codigo = await executar(db, cmd, args);
  } catch (err) {
    imprimir({ erro: err instanceof ErroDeUso ? 'uso' : 'erro_interno', mensagem: limpar((err as Error).message) });
    codigo = 1;
  } finally {
    db?.close();
  }
  process.exitCode = codigo;
  process.stdin.destroy();
}

void main();
