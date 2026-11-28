-- F02: sessões de login e unicidade de e-mail sem diferenciar maiúsculas.
-- Só o SHA-256 do token do cookie é guardado; vazar o banco não vaza sessões.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL
);

CREATE INDEX ix_sessions_user ON sessions (user_id);
CREATE INDEX ix_sessions_expires ON sessions (expires_at);

CREATE UNIQUE INDEX ux_users_email_lower ON users (lower(email));
