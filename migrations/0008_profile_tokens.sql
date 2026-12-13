-- Perfil: links de confirmação para trocar a senha ("password") e o e-mail ("email").
-- O CHECK de "kind" não pode ser alterado no SQLite, então a tabela é recriada.
-- "data" guarda o dado pendente (o novo e-mail, no caso de "email").
CREATE TABLE user_tokens_new (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('invite', 'reset', 'password', 'email')),
  data       TEXT,
  expires_at INTEGER NOT NULL,
  used_at    INTEGER,
  created_at INTEGER NOT NULL
);
INSERT INTO user_tokens_new (token_hash, user_id, kind, expires_at, used_at, created_at)
  SELECT token_hash, user_id, kind, expires_at, used_at, created_at FROM user_tokens;
DROP TABLE user_tokens;
ALTER TABLE user_tokens_new RENAME TO user_tokens;
CREATE INDEX idx_user_tokens_user ON user_tokens(user_id);
