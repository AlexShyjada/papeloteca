/**
 * Papeloteca Briefing — API (Hono) rodando em Cloudflare Workers, com D1 e Workers KV.
 * O front-end (React) é servido como assets estáticos; só /api/*, /f/* e /files/* passam por aqui.
 */
import { Hono } from "hono";
import type { AppEnv, Env } from "./env";
import { HttpError, now, parseBody } from "./http";
import { authenticate, createUserToken, endSession, markTokenUsed, refreshSession, requireUser, setPassword, startSession, tokenUser, toUser, verifyPassword } from "./auth";
import { acceptInviteSchema, changePasswordSchema, emailChangeSchema, loginSchema, profileSchema } from "./schemas";
import { emailChangedNotice, emailChangeEmail, emailConfigured, passwordChangeEmail, sendEmail } from "./email";
import { users } from "./routes/users";
import { clients } from "./routes/clients";
import { forms } from "./routes/forms";
import { columns } from "./routes/columns";
import { submissions } from "./routes/submissions";
import { publicApi } from "./routes/public";
import { stock } from "./routes/stock";
import { passwordReset } from "./routes/passwordReset";
import { deleteFiles, getFile } from "./files";

const ORPHAN_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

const app = new Hono<AppEnv>();

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message, details: err.details }, err.status as 400);
  console.error(err);
  return c.json({ error: "Erro interno. Tente novamente." }, 500);
});
app.notFound((c) => c.json({ error: "Rota não encontrada." }, 404));

// CSRF: requisições que alteram dados precisam vir da mesma origem
app.use("*", async (c, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const origin = c.req.header("origin");
    if (origin && origin !== new URL(c.req.url).origin) throw new HttpError(403, "Origem não permitida.");
  }
  await next();
  c.header("x-content-type-options", "nosniff");
});

// Página pública do formulário: /f/<slug> → form.html (o React lê o slug da URL)
app.get("/f/:slug", (c) => c.env.ASSETS.fetch(new Request(new URL("/form", c.req.url), { headers: c.req.raw.headers })));

// ---------- Autenticação
app.post("/api/auth/login", async (c) => {
  const { email, password } = await parseBody(c, loginSchema);
  const row = await authenticate(c.env, email, password);
  if (!row) {
    await new Promise((r) => setTimeout(r, 600)); // desacelera força bruta
    throw new HttpError(401, "E-mail ou senha incorretos.");
  }
  await startSession(c, row);
  return c.json({ user: toUser(row) });
});
app.post("/api/auth/password", requireUser, async (c) => {
  const { current, next } = await parseBody(c, changePasswordSchema);
  const me = c.get("user");
  const row = await c.env.DB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(me.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(current, row.password_hash))) {
    await new Promise((r) => setTimeout(r, 600));
    throw new HttpError(400, "A senha atual está incorreta.");
  }
  await setPassword(c.env, me.id, next, false);
  await refreshSession(c, me.id); // mantém este aparelho conectado; os demais deixam de valer
  return c.json({ user: { ...me, must_change_password: false } });
});
// Convite / redefinição de senha por link (público: a pessoa ainda não tem senha)
const LINK_GONE = "Este link expirou ou já foi usado. Peça um novo a quem te deu acesso.";
app.get("/api/auth/invite/:token", async (c) => {
  const row = await tokenUser(c.env, c.req.param("token"));
  if (!row || row.kind === "email") throw new HttpError(404, LINK_GONE);
  return c.json({ name: row.name, email: row.email, kind: row.kind });
});
app.post("/api/auth/invite/:token", async (c) => {
  const { password } = await parseBody(c, acceptInviteSchema);
  const row = await tokenUser(c.env, c.req.param("token"));
  if (!row || row.kind === "email") throw new HttpError(404, LINK_GONE);
  await setPassword(c.env, row.id, password, false);
  await markTokenUsed(c.env, row.token_hash);
  await refreshSession(c, row.id);
  return c.json({ user: { ...toUser(row), must_change_password: false } });
});
// "Esqueci minha senha" (público)
app.route("/api/auth/password-reset", passwordReset);

// ---------- Perfil (o próprio usuário)
app.patch("/api/auth/profile", requireUser, async (c) => {
  const { name } = await parseBody(c, profileSchema);
  const me = c.get("user");
  await c.env.DB.prepare("UPDATE users SET name = ?, updated_at = ? WHERE id = ?").bind(name, now(), me.id).run();
  return c.json({ user: { ...me, name } });
});

/** Troca de senha confirmada por e-mail: manda um link (1 hora) para criar a nova; a atual vale até lá. */
app.post("/api/auth/password-link", requireUser, async (c) => {
  const me = c.get("user");
  const origin = new URL(c.req.url).origin;
  const link = `${origin}/convite/${await createUserToken(c.env, me.id, "password")}`;
  const emailed = await sendEmail(c.env, { to: me.email, toName: me.name, ...passwordChangeEmail(origin, me.name, link) });
  // Sem envio de e-mail configurado (desenvolvimento), devolve o link para o teste não travar
  return c.json({ emailed, link: emailConfigured(c.env) ? undefined : link });
});

/** Troca de e-mail: exige a senha e só vale depois de confirmar pelo link enviado ao endereço novo. */
app.post("/api/auth/email", requireUser, async (c) => {
  const { email, password } = await parseBody(c, emailChangeSchema);
  const me = c.get("user");
  const row = await c.env.DB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(me.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    await new Promise((r) => setTimeout(r, 600));
    throw new HttpError(400, "Senha incorreta.");
  }
  if (email.toLowerCase() === me.email.toLowerCase()) throw new HttpError(400, "Esse já é o seu e-mail.");
  if (await c.env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(email).first()) throw new HttpError(409, "Já existe um usuário com esse e-mail.");
  const origin = new URL(c.req.url).origin;
  const link = `${origin}/confirmar-email/${await createUserToken(c.env, me.id, "email", email)}`;
  const emailed = await sendEmail(c.env, { to: email, toName: me.name, ...emailChangeEmail(origin, me.name, email, link) });
  return c.json({ emailed, link: emailConfigured(c.env) ? undefined : link });
});

/** Confirmação do novo e-mail (público: o link pode ser aberto em outro aparelho). */
app.post("/api/auth/email/:token", async (c) => {
  const row = await tokenUser(c.env, c.req.param("token"));
  if (!row || row.kind !== "email" || !row.data) throw new HttpError(404, "Este link expirou ou já foi usado. Peça a troca de novo no seu perfil.");
  const newEmail = row.data;
  if (await c.env.DB.prepare("SELECT 1 FROM users WHERE email = ? AND id <> ?").bind(newEmail, row.id).first()) {
    throw new HttpError(409, "Esse e-mail passou a ser usado por outra pessoa. Escolha outro no seu perfil.");
  }
  await c.env.DB.prepare("UPDATE users SET email = ?, updated_at = ? WHERE id = ?").bind(newEmail, now(), row.id).run();
  await markTokenUsed(c.env, row.token_hash);
  const origin = new URL(c.req.url).origin;
  c.executionCtx.waitUntil(sendEmail(c.env, { to: row.email, toName: row.name, ...emailChangedNotice(origin, row.name, newEmail) }));
  return c.json({ email: newEmail });
});

app.post("/api/auth/logout", (c) => {
  endSession(c);
  return c.json({ ok: true });
});
app.get("/api/auth/me", requireUser, (c) => c.json({ user: c.get("user") }));

// ---------- Público (cliente)
app.route("/api/public", publicApi);

// ---------- Admin
const admin = new Hono<AppEnv>();
admin.use("*", requireUser);
admin.use("*", async (c, next) => {
  await next();
  if (!c.res.headers.has("cache-control")) c.header("cache-control", "no-store"); // fotos do estoque definem o próprio cache
});
admin.route("/forms", forms);
admin.route("/columns", columns);
admin.route("/submissions", submissions);
admin.route("/users", users);
admin.route("/clients", clients);
admin.route("/stock", stock);
app.route("/api", admin);

// Imagens (somente admin)
app.get("/files/:id", requireUser, async (c) => {
  const row = await c.env.DB.prepare("SELECT * FROM uploads WHERE id = ?").bind(c.req.param("id"))
    .first<{ r2_key: string; content_type: string; size: number; filename: string }>();
  if (!row) throw new HttpError(404, "Arquivo não encontrado.");
  const body = await getFile(c.env, row.r2_key);
  if (!body) throw new HttpError(404, "Arquivo não encontrado.");
  const filename = (row.filename || "imagem").replace(/[^\w.\- ]/g, "_");
  return new Response(body, {
    headers: {
      "content-type": row.content_type,
      "content-length": String(row.size),
      "cache-control": "private, max-age=86400",
      "content-disposition": `inline; filename="${filename}"`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      etag: `"${c.req.param("id")}"`,
    },
  });
});

async function cleanupOrphanUploads(env: Env) {
  const { results } = await env.DB.prepare(
    // LIMIT baixo: o plano gratuito do KV permite 1.000 exclusões por dia
    "SELECT id, r2_key FROM uploads WHERE submission_id IS NULL AND created_at < ? LIMIT 100"
  ).bind(now() - ORPHAN_UPLOAD_TTL_MS).all<{ id: string; r2_key: string }>();
  if (!results.length) return;
  await deleteFiles(env, results.map((r) => r.r2_key));
  await env.DB.batch(results.map((r) => env.DB.prepare("DELETE FROM uploads WHERE id = ?").bind(r.id)));
}

export default {
  fetch: app.fetch,
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(cleanupOrphanUploads(env));
  },
} satisfies ExportedHandler<Env>;
