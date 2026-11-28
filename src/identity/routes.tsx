// Rotas de identidade (F02): cadastro, login, logout e entrada da área do organizador.
import type { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { Layout, htmlResponse } from '../web/layout.js';
import { usuarioAtual, type AppEnv } from './guards.js';
import { SESSION_COOKIE, clearSessionCookie, createSession, deleteSession, sessionCookie, type SessionUser } from './session.js';
import { MSG, authenticate, createParticipant, normalizeEmail, validateRegistration, type FieldErrors } from './users.js';

const homeDo = (u: SessionUser) => (u.role === 'organizer' ? '/organizer' : '/');

async function formBody(c: { req: { parseBody: () => Promise<Record<string, unknown>> } }): Promise<Record<string, unknown>> {
  try {
    return await c.req.parseBody();
  } catch {
    return {};
  }
}

const Field = (p: { label: string; name: string; type?: string; value?: string; error?: string }) => (
  <div>
    <label for={p.name}>{p.label}</label>
    <input id={p.name} name={p.name} type={p.type ?? 'text'} value={p.value ?? ''} />
    {p.error ? <p class="field-error">{p.error}</p> : null}
  </div>
);

function registerPage(user: SessionUser | null, values: { name?: string; email?: string }, errors: FieldErrors, status: number) {
  return htmlResponse(
    <Layout title="Cadastrar" user={user}>
      <h1>Criar conta</h1>
      <form method="post" action="/register">
        <Field label="Nome" name="name" value={values.name} error={errors.name} />
        <Field label="E-mail" name="email" type="email" value={values.email} error={errors.email} />
        <Field label="Senha" name="password" type="password" error={errors.password} />
        <p>
          <button type="submit">Cadastrar</button>
        </p>
      </form>
    </Layout>,
    status,
  );
}

function loginPage(user: SessionUser | null, email: string, errors: { email?: string; password?: string; form?: string }, status: number) {
  return htmlResponse(
    <Layout title="Entrar" user={user}>
      <h1>Entrar</h1>
      <form method="post" action="/login">
        {errors.form ? <p class="field-error">{errors.form}</p> : null}
        <Field label="E-mail" name="email" type="email" value={email} error={errors.email} />
        <Field label="Senha" name="password" type="password" error={errors.password} />
        <p>
          <button type="submit">Entrar</button>
        </p>
      </form>
    </Layout>,
    status,
  );
}

export function registrarIdentidade(app: Hono<AppEnv>): void {
  app.get('/register', (c) => {
    const user = usuarioAtual(c);
    if (user) return c.redirect('/', 302);
    return registerPage(null, {}, {}, 200);
  });

  app.post('/register', async (c) => {
    if (usuarioAtual(c)) return c.redirect('/', 302);
    const body = await formBody(c);
    // Qualquer campo extra (ex.: `role`) é ignorado: o papel gravado é sempre participante.
    const { value, errors } = validateRegistration({ name: body.name, email: body.email, password: body.password });
    if (Object.keys(errors).length > 0) return registerPage(null, value, errors, 422);

    const user = createParticipant(c.get('db'), value);
    if (!user) return registerPage(null, value, { email: MSG.emailTaken }, 409);

    const { token } = createSession(c.get('db'), user.id);
    c.header('Set-Cookie', sessionCookie(token));
    return c.redirect('/', 303);
  });

  app.get('/login', (c) => {
    const user = usuarioAtual(c);
    if (user) return c.redirect(homeDo(user), 302);
    return loginPage(null, '', {}, 200);
  });

  app.post('/login', async (c) => {
    const body = await formBody(c);
    const email = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const errors: { email?: string; password?: string } = {};
    if (!email.trim()) errors.email = MSG.required;
    if (!password) errors.password = MSG.required;
    if (errors.email || errors.password) return loginPage(null, normalizeEmail(email), errors, 422);

    const user = authenticate(c.get('db'), email, password);
    if (!user) return loginPage(null, normalizeEmail(email), { form: MSG.badCredentials }, 401);

    const { token } = createSession(c.get('db'), user.id);
    c.header('Set-Cookie', sessionCookie(token));
    return c.redirect(homeDo(user), 303);
  });

  app.post('/logout', (c) => {
    deleteSession(c.get('db'), getCookie(c, SESSION_COOKIE));
    c.header('Set-Cookie', clearSessionCookie());
    return c.redirect('/', 303);
  });

  // A guarda `exigirOrganizador` já protege /organizer/* (montada em createApp).
  app.get('/organizer', (c) => {
    const user = usuarioAtual(c)!;
    return htmlResponse(
      <Layout title="Área do organizador" user={user}>
        <h1>Área do organizador</h1>
        <p>Olá, {user.name}.</p>
        <p>
          <a href="/organizer/events">Meus eventos</a>
        </p>
      </Layout>,
    );
  });
}
