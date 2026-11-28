// F05: seção "Editar evento" da página de gestão (ordem 20), descoberta por diretório.
import { paraCampoDataHora } from '../format.js';
import type { ContextoSecao } from '../sections.js';
import { CAMPOS_EVENTO, type CampoEvento } from '../validation.js';
import { centavosParaCampo, estadoEdicao } from './estado.js';

const ROTULOS: Record<CampoEvento, string> = {
  name: 'Nome',
  startsAt: 'Data e hora de início',
  location: 'Local',
  capacity: 'Lotação',
  price: 'Preço (R$)',
};

export const secao = {
  id: 'edicao',
  ordem: 20,
  renderizar({ c, evento }: ContextoSecao) {
    if (evento.status === 'cancelled') {
      return (
        <section id="edicao">
          <p>Evento cancelado: não pode ser editado</p>
        </section>
      );
    }
    const estado = estadoEdicao.get(c);
    const gravados: Record<CampoEvento, string> = {
      name: evento.name,
      startsAt: paraCampoDataHora(evento.startsAt),
      location: evento.location,
      capacity: String(evento.capacity),
      price: centavosParaCampo(evento.priceCents),
    };
    const valores = estado ? { ...gravados, ...estado.valores } : gravados;
    const erros = estado?.erros ?? {};
    const ok = !estado && c.req.query('edicao') === 'ok';
    return (
      <section id="edicao">
        <h2>Editar evento</h2>
        {ok ? <p role="status">Evento atualizado</p> : null}
        <form method="post" action={`/organizer/events/${evento.id}/edit`}>
          {CAMPOS_EVENTO.map((campo) => (
            <div>
              <label for={`edit-${campo}`}>{ROTULOS[campo]}</label>
              <input id={`edit-${campo}`} name={campo} type={campo === 'startsAt' ? 'datetime-local' : 'text'} value={valores[campo]} />
              {erros[campo] ? <p class="field-error">{erros[campo]}</p> : null}
            </div>
          ))}
          <p>
            <button type="submit">Salvar alterações</button>
          </p>
        </form>
      </section>
    );
  },
};
