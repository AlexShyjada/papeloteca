export interface Env {
  DB: D1Database;
  /** Imagens enviadas pelos clientes (Workers KV: grátis e sem cartão; até 25 MB por arquivo). */
  FILES: KVNamespace;
  ASSETS: Fetcher;
  ADMIN_PASSWORD: string;
  SESSION_SECRET?: string;
}

export type AppEnv = { Bindings: Env };
