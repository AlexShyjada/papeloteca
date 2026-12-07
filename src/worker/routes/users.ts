import { Hono } from "hono";
import type { TemporaryPasswordResult, User } from "../../shared/types";
import type { AppEnv } from "../env";
import { hashPassword, requireAdmin, setPassword, temporaryPassword, toUser } from "../auth";
import { HttpError, now, parseBody, uuid } from "../http";
import { userCreateSchema, userUpdateSchema } from "../schemas";

/** Gestão de usuários do painel (só administradores). */
export const users = new Hono<AppEnv>();
users.use("*", requireAdmin);

type Row = Parameters<typeof toUser>[0];
const load = async (db: D1Database, id: string) => {
  const row = await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<Row>();
  if (!row) throw new HttpError(404, "Usuário não encontrado.");
  return row;
};
const adminCount = async (db: D1Database) =>
  ((await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").first<{ n: number }>())?.n ?? 0);

users.get("/", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM users ORDER BY name COLLATE NOCASE").all<Row>();
  return c.json(results.map(toUser) satisfies User[]);
});

users.post("/", async (c) => {
  const { name, email, role } = await parseBody(c, userCreateSchema);
  const exists = await c.env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(email).first();
  if (exists) throw new HttpError(409, "Já existe um usuário com esse e-mail.");
  const password = temporaryPassword();
  const t = now();
  const id = uuid();
  await c.env.DB.prepare(
    "INSERT INTO users (id, email, name, role, password_hash, must_change_password, created_at, updated_at) VALUES (?,?,?,?,?,1,?,?)"
  ).bind(id, email, name, role, await hashPassword(password), t, t).run();
  const body: TemporaryPasswordResult = { user: toUser(await load(c.env.DB, id)), temporary_password: password };
  return c.json(body, 201);
});

users.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const patch = await parseBody(c, userUpdateSchema);
  const row = await load(c.env.DB, id);
  if (patch.role === "member" && row.role === "admin") {
    if (id === c.get("user").id) throw new HttpError(400, "Você não pode tirar o seu próprio acesso de administrador.");
    if ((await adminCount(c.env.DB)) <= 1) throw new HttpError(400, "É preciso ter pelo menos um administrador.");
  }
  await c.env.DB.prepare("UPDATE users SET name = ?, role = ?, updated_at = ? WHERE id = ?")
    .bind(patch.name ?? row.name, patch.role ?? row.role, now(), id).run();
  return c.json(toUser(await load(c.env.DB, id)));
});

/** Gera uma senha temporária nova; o usuário é desconectado de todos os aparelhos e precisa trocá-la ao entrar. */
users.post("/:id/reset-password", async (c) => {
  const id = c.req.param("id");
  if (id === c.get("user").id) throw new HttpError(400, "Para mudar a sua senha, use “Alterar senha” no menu da conta.");
  await load(c.env.DB, id);
  const password = temporaryPassword();
  await setPassword(c.env, id, password, true);
  const body: TemporaryPasswordResult = { user: toUser(await load(c.env.DB, id)), temporary_password: password };
  return c.json(body);
});

users.delete("/:id", async (c) => {
  const id = c.req.param("id");
  if (id === c.get("user").id) throw new HttpError(400, "Você não pode remover a sua própria conta.");
  const row = await load(c.env.DB, id);
  if (row.role === "admin" && (await adminCount(c.env.DB)) <= 1) throw new HttpError(400, "É preciso ter pelo menos um administrador.");
  await c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});
