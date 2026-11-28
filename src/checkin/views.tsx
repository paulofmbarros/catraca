// Marcação da seção Check-in (renderizada no servidor; o Hono JSX escapa os valores).
import type { EstadoCheckin } from './estado.js';

const COR: Record<string, string> = {
  liberado: '#166534',
  invalido: '#991b1b',
  cancelado: '#991b1b',
  nao_confirmado: '#92400e',
  ja_utilizado: '#92400e',
  erro: '#991b1b',
};

export function SecaoCheckin({ eventoId, estado }: { eventoId: string; estado?: EstadoCheckin }) {
  const valor = estado && estado.resultado !== 'liberado' ? estado.digitado : '';
  return (
    <section id="checkin">
      <h2>Check-in</h2>
      <form method="post" action={`/organizer/events/${eventoId}/check-in`}>
        <label for="codigo-checkin">Código do ingresso</label>{' '}
        <input id="codigo-checkin" name="code" type="text" value={valor} autocomplete="off" autofocus />{' '}
        <button type="submit">Validar</button>
      </form>
      {estado ? (
        <p id="resultado-checkin" role="status" data-resultado={estado.resultado} style={`font-weight:bold;color:${COR[estado.resultado] ?? 'inherit'}`}>{estado.mensagem}</p>
      ) : null}
    </section>
  );
}
