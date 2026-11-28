import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { descobrirSecoes, renderizarSecoes, type ContextoSecao } from '../../src/events/sections.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(AQUI, 'fixtures');
const tmps: string[] = [];
afterEach(() => {
  for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  vi.restoreAllMocks();
});

// Dentro de tests/ para o esbuild achar o tsconfig (JSX do Hono).
function tmpDir(): string {
  const d = fs.mkdtempSync(path.join(AQUI, '.sec-'));
  tmps.push(d);
  return d;
}
const ctx = {} as ContextoSecao;
const html = async (secs: Awaited<ReturnType<typeof descobrirSecoes>>) => (await renderizarSecoes(ctx, secs)).map(String).join('');

describe('registro de seções', () => {
  it('descobre_secoes_por_sufixo_e_ordena', async () => {
    const d = tmpDir();
    fs.mkdirSync(path.join(d, 'sub/fundo'), { recursive: true });
    const mk = (rel: string, id: string, ordem: number) =>
      fs.writeFileSync(path.join(d, rel), `export const secao = { id: '${id}', ordem: ${ordem}, renderizar: () => '<p>${id}</p>' };`);
    mk('b.secao.ts', 'b', 20);
    mk('sub/a.secao.ts', 'a', 20);
    mk('sub/fundo/c.secao.js', 'c', 5);
    fs.writeFileSync(path.join(d, 'ignorado.ts'), "export const secao = { id: 'x', ordem: 1, renderizar: () => 'x' };");
    const secs = await descobrirSecoes(d);
    expect(secs.map((s) => s.id)).toEqual(['c', 'a', 'b']);
    expect(await html(secs)).toBe('<p>c</p><p>a</p><p>b</p>');
  });

  it('fixture de exemplo aparece uma vez e vem antes (ordem 5)', async () => {
    const secs = await descobrirSecoes(FIX);
    expect(secs.map((s) => s.id)).toEqual(['exemplo-contrato', 'quebrada-contrato']);
  });

  it('secao_que_lanca_erro_e_isolada', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const saida = await html(await descobrirSecoes(FIX));
    expect(saida).toContain('Seção de exemplo do contrato');
    expect(saida).toContain('Seção indisponível');
    expect(saida).not.toContain('falha de proposito do contrato');
    expect(String(log.mock.calls.flat().map(String))).toContain('falha de proposito do contrato');
  });

  it('retorno invalido, null e arquivo sem export valido', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const d = tmpDir();
    fs.writeFileSync(path.join(d, 'nulo.secao.ts'), "export const secao = { id: 'n', ordem: 1, renderizar: () => null };");
    fs.writeFileSync(path.join(d, 'num.secao.ts'), "export const secao = { id: 'm', ordem: 2, renderizar: () => 42 };");
    fs.writeFileSync(path.join(d, 'vazio.secao.ts'), 'export const outra = 1;');
    fs.writeFileSync(path.join(d, 'sintaxe.secao.ts'), 'export const = ;');
    const saida = await html(await descobrirSecoes(d));
    expect(saida.match(/Seção indisponível/g)).toHaveLength(3);
  });

  it('pagina_renderiza_sem_nenhuma_secao', async () => {
    const d = tmpDir();
    expect(await descobrirSecoes(d)).toEqual([]);
    expect(await renderizarSecoes(ctx, [])).toEqual([]);
  });
});
