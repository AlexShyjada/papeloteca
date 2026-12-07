import { Hono } from "hono";
import type { InviteResult, User } from "../../shared/types";
import type { AppEnv } from "../env";
import { createUserToken, requireAdmin, type TokenKind, toUser, unusablePassword } from "../auth";
import { inviteEmail, sendEmail } from "../email";
import { HttpError, now, parseBody, uuid } from "../http";
import type { Context } from "hono";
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

/** Gera o link (7 dias), manda por e-mail se o Brevo estiver configurado e devolve o link para copiar. */
async function issueLink(c: Context<AppEnv>, row: Row, kind: Extract<TokenKind, "invite" | "reset">): Promise<InviteResult> {
  const token = await createUserToken(c.env, row.id, kind);
  const origin = new URL(c.req.url).origin;
  const link = `${origin}/convite/${token}`;
  const mail = inviteEmail(origin, row.name, link, kind);
  const emailed = await sendEmail(c.env, { to: row.email, toName: row.name, ...mail });
  return { user: toUser(row), link, emailed };
}

users.post("/", async (c) => {
  const { name, email, role } = await parseBody(c, userCreateSchema);
  const exists = await c.env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(email).first();
  if (exists) throw new HttpError(409, "Já existe um usuário com esse e-mail.");
  const t = now();
  const id = uuid();
  await c.env.DB.prepare(
    "INSERT INTO users (id, email, name, role, password_hash, must_change_password, created_at, updated_at) VALUES (?,?,?,?,?,1,?,?)"
  ).bind(id, email, name, role, await unusablePassword(), t, t).run();
  return c.json(await issueLink(c, await load(c.env.DB, id), "invite"), 201);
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

/** Redefinição: a senha atual deixa de valer (todos os aparelhos saem) e um link novo é gerado. */
users.post("/:id/reset-password", async (c) => {
  const id = c.req.param("id");
  if (id === c.get("user").id) throw new HttpError(400, "Para mudar a sua senha, use “Alterar senha” no menu da conta.");
  await load(c.env.DB, id);
  await c.env.DB.prepare("UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?")
    .bind(await unusablePassword(), now(), id).run();
  return c.json(await issueLink(c, await load(c.env.DB, id), "reset"));
});

/** Reenvia o convite de quem ainda não criou a senha (gera um link novo). */
users.post("/:id/resend-invite", async (c) => {
  const row = await load(c.env.DB, c.req.param("id"));
  if (!row.must_change_password) throw new HttpError(400, "Essa pessoa já criou a senha.");
  return c.json(await issueLink(c, row, "invite"));
});

users.delete("/:id", async (c) => {
  const id = c.req.param("id");
  if (id === c.get("user").id) throw new HttpError(400, "Você não pode remover a sua própria conta.");
  const row = await load(c.env.DB, id);
  if (row.role === "admin" && (await adminCount(c.env.DB)) <= 1) throw new HttpError(400, "É preciso ter pelo menos um administrador.");
  await c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});
