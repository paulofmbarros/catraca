// Layout comum do produto: documento pt-BR com cabeçalho que muda conforme a sessão.
import type { FC, PropsWithChildren } from 'hono/jsx';
import type { SessionUser } from '../identity/session.js';

interface LayoutProps {
  title: string;
  user: SessionUser | null;
}

const css = `
  body{font-family:system-ui,sans-serif;margin:0;color:#1a1a1a}
  header{display:flex;gap:1rem;align-items:center;padding:.75rem 1.25rem;border-bottom:1px solid #ddd}
  header .brand{font-weight:700;margin-right:auto;color:inherit;text-decoration:none}
  header form{margin:0}
  main{max-width:56rem;margin:1.5rem auto;padding:0 1.25rem}
  label{display:block;margin:.75rem 0 .25rem}
  input{padding:.4rem;width:20rem;max-width:100%}
  .field-error{color:#b00020;margin:.25rem 0 0}
  button{padding:.4rem .9rem;cursor:pointer}
`;

export const Layout: FC<PropsWithChildren<LayoutProps>> = ({ title, user, children }) => (
  <html lang="pt-BR">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{title} · Catraca</title>
      <style>{css}</style>
    </head>
    <body>
      <header>
        <a class="brand" href="/">
          Catraca
        </a>
        {user ? (
          <>
            {user.role === 'organizer' && <a href="/organizer">Área do organizador</a>}
            {user.role === 'participant' && <a href="/tickets">Meus ingressos</a>}
            <span>{user.name}</span>
            <form method="post" action="/logout">
              <button type="submit">Sair</button>
            </form>
          </>
        ) : (
          <>
            <a href="/login">Entrar</a>
            <a href="/register">Cadastrar</a>
          </>
        )}
      </header>
      <main>{children}</main>
    </body>
  </html>
);

/** Renderiza um elemento JSX síncrono para uma string de documento HTML completo. */
export function renderPage(element: unknown): string {
  return '<!doctype html>' + String(element);
}

export function htmlResponse(element: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(renderPage(element), {
    status,
    headers: { 'content-type': 'text/html; charset=UTF-8', ...headers },
  });
}

/** Página inicial provisória (a F07 a substitui pela vitrine). */
export function paginaInicial(user: SessionUser | null): Response {
  return htmlResponse(
    <Layout title="Início" user={user}>
      <h1>Catraca</h1>
      <p>Ingressos para eventos pequenos.</p>
    </Layout>,
  );
}

/** Página de erro padrão (403, 404...). O corpo depende só do título, da mensagem e do usuário. */
export function errorPage(user: SessionUser | null, status: number, title: string, message?: string): Response {
  return htmlResponse(
    <Layout title={title} user={user}>
      <h1>{title}</h1>
      {message ? <p>{message}</p> : null}
    </Layout>,
    status,
  );
}
