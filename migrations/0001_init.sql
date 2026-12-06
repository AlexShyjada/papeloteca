-- Formulários de briefing (o admin pode ter vários; cada um tem um link público /f/<slug>)
CREATE TABLE forms (
  id              TEXT PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  success_message TEXT NOT NULL DEFAULT '',
  active          INTEGER NOT NULL DEFAULT 1,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);

-- Perguntas do formulário. config = JSON ({"choices": [...]} ou {"max_files": 5})
CREATE TABLE questions (
  id        TEXT NOT NULL,
  form_id   TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  position  INTEGER NOT NULL,
  type      TEXT NOT NULL,
  label     TEXT NOT NULL,
  help      TEXT NOT NULL DEFAULT '',
  required  INTEGER NOT NULL DEFAULT 0,
  config    TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (form_id, id)
);
CREATE INDEX idx_questions_form ON questions(form_id, position);

-- Etapas do kanban (criadas/ordenadas pelo admin)
CREATE TABLE columns (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  color      TEXT NOT NULL DEFAULT 'gray',
  position   INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

-- Pedidos. answers = JSON com uma cópia (snapshot) das perguntas no momento do envio,
-- assim editar o formulário depois não quebra briefings antigos.
CREATE TABLE submissions (
  id           TEXT PRIMARY KEY,
  form_id      TEXT NOT NULL REFERENCES forms(id),
  column_id    TEXT NOT NULL REFERENCES columns(id),
  position     REAL NOT NULL,
  title        TEXT NOT NULL,
  client_name  TEXT NOT NULL,
  client_email TEXT NOT NULL,
  answers      TEXT NOT NULL,
  notes        TEXT NOT NULL DEFAULT '',
  ip_hash      TEXT NOT NULL DEFAULT '',
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX idx_submissions_column ON submissions(column_id, position);
CREATE INDEX idx_submissions_ip ON submissions(ip_hash, created_at);

-- Imagens no R2. submission_id fica NULL até o cliente enviar o formulário.
CREATE TABLE uploads (
  id            TEXT PRIMARY KEY,
  form_id       TEXT NOT NULL,
  submission_id TEXT REFERENCES submissions(id) ON DELETE CASCADE,
  r2_key        TEXT NOT NULL,
  content_type  TEXT NOT NULL,
  size          INTEGER NOT NULL,
  filename      TEXT NOT NULL DEFAULT '',
  ip_hash       TEXT NOT NULL DEFAULT '',
  created_at    INTEGER NOT NULL
);
CREATE INDEX idx_uploads_submission ON uploads(submission_id);
CREATE INDEX idx_uploads_orphans ON uploads(created_at) WHERE submission_id IS NULL;
CREATE INDEX idx_uploads_ip ON uploads(ip_hash, created_at);

-- ---------- Dados iniciais ----------
INSERT INTO columns (id, name, color, position, created_at) VALUES
  ('col-novo',       'Novo pedido',        'blue',   0, 0),
  ('col-analise',    'Em análise',         'purple', 1, 0),
  ('col-aguardando', 'Aguardando cliente', 'yellow', 2, 0),
  ('col-producao',   'Em produção',        'orange', 3, 0),
  ('col-revisao',    'Revisão',            'teal',   4, 0),
  ('col-concluido',  'Concluído',          'green',  5, 0);

INSERT INTO forms (id, slug, title, description, success_message, active, created_at, updated_at) VALUES
  ('form-padrao', 'briefing', 'Briefing de projeto',
   'Conte para a gente sobre o seu pedido. Quanto mais detalhes, melhor a proposta.',
   'Recebemos seu briefing! Entraremos em contato em até 2 dias úteis.', 1, 0, 0);

INSERT INTO questions (id, form_id, position, type, label, help, required, config) VALUES
  ('q-objetivo',  'form-padrao', 0, 'long_text',       'Qual é o objetivo do projeto?', 'O que você espera alcançar com essa entrega?', 1, '{}'),
  ('q-publico',   'form-padrao', 1, 'long_text',       'Quem é o público-alvo?', 'Idade, perfil, contexto de uso…', 1, '{}'),
  ('q-entregas',  'form-padrao', 2, 'multiple_choice', 'Quais entregáveis você precisa?', '', 1, '{"choices":["Identidade visual","Peças para redes sociais","Site / landing page","Interface de aplicativo","Material impresso","Apresentação"]}'),
  ('q-prazo',     'form-padrao', 3, 'date',            'Prazo desejado', '', 0, '{}'),
  ('q-orcamento', 'form-padrao', 4, 'dropdown',        'Faixa de orçamento', '', 0, '{"choices":["Até R$ 2.000","R$ 2.000 – R$ 5.000","R$ 5.000 – R$ 15.000","Acima de R$ 15.000","Ainda não sei"]}'),
  ('q-refs',      'form-padrao', 5, 'images',          'Referências visuais', 'Envie imagens de coisas que você gosta (ou não gosta). JPG, PNG, WebP ou GIF.', 0, '{"max_files":8}'),
  ('q-links',     'form-padrao', 6, 'long_text',       'Links de referência', 'Sites, perfis ou concorrentes, um por linha.', 0, '{}'),
  ('q-obs',       'form-padrao', 7, 'long_text',       'Algo mais que devemos saber?', '', 0, '{}');
