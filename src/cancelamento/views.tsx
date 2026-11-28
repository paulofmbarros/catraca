export const TEXTO_CONFIRMAR = 'Confirmar cancelamento: esta ação não pode ser desfeita';

export function SecaoCancelamento({ eventoId, etapa }: { eventoId: string; etapa: 'inicial' | 'confirmar' }) {
  const action = `/organizer/events/${eventoId}/cancel`;
  return (
    <section id="cancelamento" data-secao="cancelamento" data-etapa={etapa}>
      <h2>Cancelar evento</h2>
      {etapa === 'confirmar' ? (
        <form method="post" action={action}>
          <input type="hidden" name="confirmar" value="sim" />
          <p>
            <button type="submit">{TEXTO_CONFIRMAR}</button>
          </p>
          <p>
            <a href={`/organizer/events/${eventoId}`}>Voltar</a>
          </p>
        </form>
      ) : (
        <form method="post" action={action}>
          <p>
            <button type="submit">Cancelar evento</button>
          </p>
        </form>
      )}
    </section>
  );
}
