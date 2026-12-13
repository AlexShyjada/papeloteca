-- Clientes da Papeloteca. Um cliente por e-mail; cada envio de formulário atualiza nome/telefone/CPF.
CREATE TABLE clients (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone      TEXT NOT NULL DEFAULT '',   -- só dígitos, com DDD
  cpf        TEXT,                       -- só dígitos (opcional)
  notes      TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

ALTER TABLE submissions ADD COLUMN client_id TEXT REFERENCES clients(id);
CREATE INDEX idx_submissions_client ON submissions(client_id, created_at);

-- Clientes a partir dos pedidos já existentes (agrupados por e-mail)
INSERT INTO clients (id, name, email, phone, cpf, notes, created_at, updated_at)
SELECT lower(hex(randomblob(16))), MAX(client_name), lower(client_email), '', NULL, '', MIN(created_at), MAX(created_at)
FROM submissions GROUP BY lower(client_email);

UPDATE submissions SET client_id = (SELECT c.id FROM clients c WHERE c.email = lower(submissions.client_email));
