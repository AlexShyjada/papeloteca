/**
 * Armazenamento das imagens (envios dos clientes e fotos do estoque) no Workers KV.
 * KV não precisa de ativação no painel (o R2 precisa) e aceita arquivos de até 25 MB;
 * o limite do sistema é 10 MB por imagem. O banco (D1) guarda tipo, tamanho e nome.
 */
import type { Env } from "./env";

export const putFile = (env: Env, key: string, data: Uint8Array) => env.FILES.put(key, data);

export const getFile = (env: Env, key: string) => env.FILES.get(key, "stream");

export async function deleteFiles(env: Env, keys: string[]) {
  await Promise.all(keys.map((k) => env.FILES.delete(k)));
}
