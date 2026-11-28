// Seção "Painel" da página de gestão (F10). Roda só depois da guarda de propriedade (F02) da rota de F03.
// Falha no cálculo sobe: o isolamento de F03 mostra "Seção indisponível" (nunca zeros inventados).
import { PAINEL_ROTULOS, calcularPainel, valoresDoPainel } from './painel.js';

export const secao = {
  id: 'painel',
  ordem: 10,
  renderizar: ({ db, evento }: { db: Parameters<typeof calcularPainel>[0]; evento: { id: string } }) => {
    const painel = calcularPainel(db, evento.id);
    if (!painel) return null;
    const valores = valoresDoPainel(painel);
    return (
      <section id="painel" data-secao="painel">
        <h2>Painel</h2>
        {PAINEL_ROTULOS.map(({ chave, rotulo }) => (
          <p data-metrica={chave}>
            {rotulo}: <strong>{valores[chave]}</strong>
          </p>
        ))}
      </section>
    );
  },
};
