// Registro de seções da página de gestão (F03), descoberto por diretório.
// Cada feature da Wave 5 adiciona um arquivo `*.secao.tsx` (ou .ts/.js) em qualquer subpasta
// de `src/` que exporte `secao`; nenhum arquivo compartilhado é editado.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Context } from 'hono';
import { html, raw } from 'hono/html';
import type { Child } from 'hono/jsx';
import type { Db } from '../db/index.js';
import type { AppEnv } from '../identity/guards.js';
import type { SessionUser } from '../identity/session.js';
import type { Evento } from './model.js';

export interface ContextoSecao {
  c: Context<AppEnv>;
  db: Db;
  user: SessionUser;
  evento: Evento;
}

export interface SecaoGestao {
  /** Único entre as seções. */
  id: string;
  /** Sugestão: Painel 10, Edição 20, Check-in 30, Cancelamento 90. Empate desfeito por `id`. */
  ordem: number;
  /** JSX (ou string de HTML) ou `null` para não ocupar espaço. */
  renderizar(contexto: ContextoSecao): unknown;
}

export const SECAO_RE = /\.secao\.(tsx|ts|js)$/;
const SRC_DIR = fileURLToPath(new URL('..', import.meta.url));

function arquivosDeSecao(dir: string): string[] {
  const achados: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) achados.push(...arquivosDeSecao(full));
    else if (ent.isFile() && SECAO_RE.test(ent.name)) achados.push(full);
  }
  return achados.sort();
}

const secaoValida = (s: unknown): s is SecaoGestao => {
  const x = s as Partial<SecaoGestao> | null;
  return !!x && typeof x.id === 'string' && x.id !== '' && typeof x.ordem === 'number' && Number.isFinite(x.ordem) && typeof x.renderizar === 'function';
};

/** Carrega todas as seções de `dir` (sem cache), ordenadas por `ordem` e depois `id`. */
export async function descobrirSecoes(dir: string = SRC_DIR): Promise<SecaoGestao[]> {
  const secoes = new Map<string, SecaoGestao>();
  for (const arquivo of arquivosDeSecao(dir)) {
    try {
      const mod = (await import(pathToFileURL(arquivo).href)) as { secao?: unknown };
      if (!secaoValida(mod.secao)) throw new Error('o arquivo não exporta uma `secao` válida (id, ordem, renderizar)');
      if (secoes.has(mod.secao.id)) throw new Error(`id de seção duplicado: ${mod.secao.id}`);
      secoes.set(mod.secao.id, mod.secao);
    } catch (err) {
      // Arquivo defeituoso não derruba a página: vira um marcador "Seção indisponível".
      console.error(`[secoes] falha ao carregar ${arquivo}:`, err);
      const id = `invalida:${path.basename(arquivo)}`;
      secoes.set(id, {
        id,
        ordem: Number.MAX_SAFE_INTEGER,
        renderizar: () => {
          throw new Error(`seção não carregada: ${arquivo}`);
        },
      });
    }
  }
  return [...secoes.values()].sort((a, b) => a.ordem - b.ordem || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

let cache: Promise<SecaoGestao[]> | null = null;

/** Seções de `src/`, carregadas uma vez por processo no primeiro acesso. */
export function obterSecoes(): Promise<SecaoGestao[]> {
  cache ??= descobrirSecoes();
  return cache;
}

/** Só para testes. */
export function limparCacheDeSecoes(): void {
  cache = null;
}

/** HTML pronto de cada seção, na ordem. Falha em uma seção é isolada e vai ao log. */
export async function renderizarSecoes(contexto: ContextoSecao, secoes: SecaoGestao[]): Promise<Child[]> {
  const out: Child[] = [];
  for (const s of secoes) {
    try {
      const r = await s.renderizar(contexto);
      if (r === null || r === undefined) continue;
      if (typeof r !== 'object' && typeof r !== 'string') throw new Error(`seção ${s.id} devolveu um valor inválido (${typeof r})`);
      const texto = typeof r === 'string' ? r : await Promise.resolve((r as { toString(): string | Promise<string> }).toString());
      out.push(raw(texto));
    } catch (err) {
      console.error(`[secoes] seção "${s.id}" falhou:`, err);
      out.push(html`<section class="secao-indisponivel"><p>Seção indisponível</p></section>`);
    }
  }
  return out;
}
