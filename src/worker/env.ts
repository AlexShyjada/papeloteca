export interface Env {
  DB: D1Database;
  /** Imagens (Workers KV). */
  FILES: KVNamespace;
  ASSETS: Fetcher;
  /** Senha do primeiro acesso: com a tabela de usuários vazia, cria o primeiro administrador. */
  ADMIN_PASSWORD?: string;
  /** Opcional: sem ele, a chave das sessões é gerada e guardada no D1 (app_settings). */
  SESSION_SECRET?: string;
  /** E-mails (Brevo): chave da API e remetente verificado. Opcionais. */
  BREVO_API_KEY?: string;
  EMAIL_FROM?: string;
  /** Mesmo que EMAIL_FROM (nome alternativo aceito). */
  MAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
}

export type AppEnv = { Bindings: Env; Variables: { user: import("../shared/types").User } };
