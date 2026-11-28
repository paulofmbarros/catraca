import type { ContextoSecao } from '../events/sections.js';
import { resultadoDaRequisicao } from './estado.js';
import { SecaoCheckin } from './views.js';

export const secao = {
  id: 'checkin',
  ordem: 30,
  renderizar: ({ c, evento }: ContextoSecao) => <SecaoCheckin eventoId={evento.id} estado={resultadoDaRequisicao(c)} />,
};
