/**
 * Papeloteca Briefing — API (Hono) rodando em Cloudflare Workers, com D1 e Workers KV.
 * O front-end (React) é servido como assets estáticos; só /api/*, /f/* e /files/* passam por aqui.
 */
import { Hono } from "hono";
import type { AppEnv, Env } from "./env";
import { HttpError, now, parseBody } from "./http";
import { endSession, passwordMatches, requireAdmin, startSession } from "./auth";
import { loginSchema } from "./schemas";
import { forms } from "./routes/forms";
import { columns } from "./routes/columns";
import { submissions } from "./routes/submissions";
import { publicApi } from "./routes/public";
import { stock } from "./routes/stock";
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
  const { password } = await parseBody(c, loginSchema);
  if (!(await passwordMatches(password, c.env))) {
    await new Promise((r) => setTimeout(r, 600)); // desacelera força bruta
    throw new HttpError(401, "Senha incorreta.");
  }
  await startSession(c);
  return c.json({ ok: true });
});
app.post("/api/auth/logout", (c) => {
  endSession(c);
  return c.json({ ok: true });
});
app.get("/api/auth/me", requireAdmin, (c) => c.json({ ok: true }));

// ---------- Público (cliente)
app.route("/api/public", publicApi);

// ---------- Admin
const admin = new Hono<AppEnv>();
admin.use("*", requireAdmin);
admin.use("*", async (c, next) => {
  await next();
  if (!c.res.headers.has("cache-control")) c.header("cache-control", "no-store"); // fotos do estoque definem o próprio cache
});
admin.route("/forms", forms);
admin.route("/columns", columns);
admin.route("/submissions", submissions);
admin.route("/stock", stock);
app.route("/api", admin);

// Imagens (somente admin)
app.get("/files/:id", requireAdmin, async (c) => {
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
    },
  });
});

async function cleanupOrphanUploads(env: Env) {
  const { results } = await env.DB.prepare(
    "SELECT id, r2_key FROM uploads WHERE submission_id IS NULL AND created_at < ? LIMIT 500"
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
