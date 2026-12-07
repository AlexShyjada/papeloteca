-- Links de convite (usuário novo) e de redefinição de senha (reset pelo admin).
-- Guardamos só o hash SHA-256 do token; o token em si vai no link do e-mail.
CREATE TABLE user_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('invite', 'reset')),
  expires_at INTEGER NOT NULL,
  used_at    INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_user_tokens_user ON user_tokens(user_id);

-- Configurações internas do sistema (ex.: chave das sessões, gerada automaticamente
-- quando o segredo SESSION_SECRET não foi configurado no Worker).
CREATE TABLE app_settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
