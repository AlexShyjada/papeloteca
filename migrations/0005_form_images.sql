-- Imagens do banco (src/shared/imageLibrary.ts) escolhidas para cada formulário.
ALTER TABLE forms ADD COLUMN cover_image TEXT NOT NULL DEFAULT 'materiais';
ALTER TABLE forms ADD COLUMN end_image TEXT NOT NULL DEFAULT 'envelope';
