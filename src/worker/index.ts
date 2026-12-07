/**
 * Papeloteca Briefing — API (Hono) rodando em Cloudflare Workers, com D1 e Workers KV.
 * O front-end (React) é servido como assets estáticos; só /api/*, /f/* e /files/* passam por aqui.
 */
import { Hono } from "hono";
import type { AppEnv, Env } from "./env";
import { HttpError, now, parseBody } from "./http";
import { authenticate, endSession, markTokenUsed, refreshSession, requireUser, setPassword, startSession, tokenUser, toUser, verifyPassword } from "./auth";
import { acceptInviteSchema, changePasswordSchema, loginSchema } from "./schemas";
import { users } from "./routes/users";
import { clients } from "./routes/clients";
import { forms } from "./routes/forms";
import { columns } from "./routes/columns";
import { submissions } from "./routes/submissions";
import { publicApi } from "./routes/public";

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
app.get("/api/auth/invite/:token", async (c) => {
  const row = await tokenUser(c.env, c.req.param("token"));
  if (!row) throw new HttpError(404, "Este link expirou ou já foi usado. Peça um novo a quem te deu acesso.");
  return c.json({ name: row.name, email: row.email, kind: row.kind });
});
app.post("/api/auth/invite/:token", async (c) => {
  const { password } = await parseBody(c, acceptInviteSchema);
  const row = await tokenUser(c.env, c.req.param("token"));
  if (!row) throw new HttpError(404, "Este link expirou ou já foi usado. Peça um novo a quem te deu acesso.");
  await setPassword(c.env, row.id, password, false);
  await markTokenUsed(c.env, row.token_hash);
  await refreshSession(c, row.id);
  return c.json({ user: { ...toUser(row), must_change_password: false } });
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
admin.use("*", async (c, next) => { await next(); c.header("cache-control", "no-store"); });
admin.route("/forms", forms);
admin.route("/columns", columns);
admin.route("/submissions", submissions);
admin.route("/users", users);
admin.route("/clients", clients);
app.route("/api", admin);

// Imagens (somente admin)
app.get("/files/:id", requireUser, async (c) => {
  const row = await c.env.DB.prepare("SELECT * FROM uploads WHERE id = ?").bind(c.req.param("id"))
    .first<{ r2_key: string; content_type: string; size: number; filename: string }>();
  if (!row) throw new HttpError(404, "Arquivo não encontrado.");
  const body = await c.env.FILES.get(row.r2_key, "stream");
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
  await Promise.all(results.map((r) => env.FILES.delete(r.r2_key)));
  await env.DB.batch(results.map((r) => env.DB.prepare("DELETE FROM uploads WHERE id = ?").bind(r.id)));
}

export default {
  fetch: app.fetch,
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(cleanupOrphanUploads(env));
  },
} satisfies ExportedHandler<Env>;
