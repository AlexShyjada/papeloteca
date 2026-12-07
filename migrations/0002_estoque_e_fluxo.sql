-- ---------- Fluxo de pedidos com orçamento ----------
-- "role" marca etapas com comportamento especial (o nome continua editável):
--   quote_review = orçamento em avaliação do cliente (mostra Aprovar / Reprovar)
--   approved     = destino quando o cliente aprova
--   canceled     = destino quando o cliente reprova
ALTER TABLE columns ADD COLUMN role TEXT;
CREATE UNIQUE INDEX idx_columns_role ON columns(role) WHERE role IS NOT NULL;

-- Etapas antigas que deixam de existir: os pedidos vão para a etapa equivalente
UPDATE submissions SET column_id = 'col-producao' WHERE column_id = 'col-revisao'
  AND EXISTS (SELECT 1 FROM columns WHERE id = 'col-producao');
DELETE FROM columns WHERE id = 'col-revisao'
  AND NOT EXISTS (SELECT 1 FROM submissions WHERE column_id = 'col-revisao');

UPDATE columns SET name = 'Novo pedido',             color = 'blue',   position = 0 WHERE id = 'col-novo';
UPDATE columns SET name = 'Montando orçamento',      color = 'purple', position = 1 WHERE id = 'col-analise';
UPDATE columns SET name = 'Orçamento em avaliação',  color = 'yellow', position = 2, role = 'quote_review' WHERE id = 'col-aguardando';
UPDATE columns SET name = 'Pedido em produção',      color = 'orange', position = 4 WHERE id = 'col-producao';
UPDATE columns SET name = 'Aguardando retirada',     color = 'green',  position = 5 WHERE id = 'col-concluido';

INSERT OR IGNORE INTO columns (id, name, color, position, created_at, role) VALUES
  ('col-aprovado',  'Pedido aprovado', 'teal', 3, 0, 'approved'),
  ('col-cancelado', 'Cancelados',      'red',  6, 0, 'canceled');

-- ---------- Estoque ----------
-- kind = 'supply'  (insumo):      quantity = quantidade total do pacote, used = quantos já foram usados,
--                                 price_cents = valor do pacote
-- kind = 'durable' (bem durável): quantity = unidades, used = quantos usos já teve,
--                                 price_cents = valor pago, payback_uses = em quantos usos precisa se pagar
CREATE TABLE stock_items (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('supply', 'durable')),
  quantity     INTEGER NOT NULL DEFAULT 0,
  used         INTEGER NOT NULL DEFAULT 0,
  price_cents  INTEGER NOT NULL DEFAULT 0,
  payback_uses INTEGER,
  photo_key    TEXT,
  photo_type   TEXT,
  photo_size   INTEGER,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX idx_stock_name ON stock_items(name COLLATE NOCASE);

-- Formulário padrão: a data de entrega passa a ser obrigatória
UPDATE questions SET label = 'Data de entrega', help = 'Quando você precisa receber o pedido?', required = 1
  WHERE form_id = 'form-padrao' AND id = 'q-prazo';
