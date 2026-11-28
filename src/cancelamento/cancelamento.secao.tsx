import type { ContextoSecao } from '../events/sections.js';
import { etapaDaRequisicao } from './estado.js';
import { SecaoCancelamento } from './views.js';

export const secao = {
  id: 'cancelamento',
  ordem: 90,
  renderizar({ c, evento }: ContextoSecao) {
    if (evento.status !== 'published') return null;
    return <SecaoCancelamento eventoId={evento.id} etapa={etapaDaRequisicao(c) ?? 'inicial'} />;
  },
};
