-- Usuários do painel (login por e-mail e senha).
-- role: 'admin' cria usuários e reseta senhas; 'member' usa o painel.
-- password_hash: PBKDF2-SHA256 com sal ("pbkdf2$<iterações>$<sal>$<hash>").
-- must_change_password: 1 quando a senha é temporária (criada ou resetada por um admin).
-- Primeiro acesso: com a tabela vazia, o e-mail digitado + o segredo ADMIN_PASSWORD criam o primeiro admin.
CREATE TABLE users (
  id                   TEXT PRIMARY KEY,
  email                TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name                 TEXT NOT NULL,
  role                 TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  password_hash        TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at           INTEGER NOT NULL,
  updated_at           INTEGER NOT NULL
);
