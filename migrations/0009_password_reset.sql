-- Redefinição de senha pela tela de login ("Esqueci minha senha").

-- Versão da sessão: entra na assinatura do cookie. Ao trocar a senha ela sobe e
-- todas as sessões abertas daquele usuário deixam de valer.
ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;

-- Links de redefinição: guardamos só o SHA-256 do token (o token vai no e-mail).
-- Valem 30 minutos e uma única vez; pedir um link novo apaga os anteriores.
CREATE TABLE password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  used_at    INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_password_resets_user ON password_resets(user_id);

-- Pedidos de link, para limitar abuso: no máximo 5 por IP e 3 por e-mail por hora.
-- Guardamos só hashes (do IP e do e-mail), nunca os valores.
CREATE TABLE password_reset_requests (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash    TEXT NOT NULL,
  email_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_reset_requests_ip ON password_reset_requests(ip_hash, created_at);
CREATE INDEX idx_reset_requests_email ON password_reset_requests(email_hash, created_at);
