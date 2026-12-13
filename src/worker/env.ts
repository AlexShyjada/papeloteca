export interface Env {
  DB: D1Database;
  /** Imagens (Workers KV). */
  FILES: KVNamespace;
  ASSETS: Fetcher;
  ADMIN_PASSWORD: string;
  SESSION_SECRET?: string;
}

export type AppEnv = { Bindings: Env };
