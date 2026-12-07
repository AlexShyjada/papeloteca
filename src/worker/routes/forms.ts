import { type Context, Hono } from "hono";
import type { FormSummary, FormWithQuestions } from "../../shared/types";
import type { AppEnv, Env } from "../env";
import { HttpError, now, parseBody, slugify, uuid } from "../http";
import { type FormRow, getQuestions, mapForm } from "../db";
import { formSchema } from "../schemas";

export const forms = new Hono<AppEnv>();

async function loadForm(env: Env, id: string): Promise<FormWithQuestions> {
  const form = await env.DB.prepare("SELECT * FROM forms WHERE id = ?").bind(id).first<FormRow>();
  if (!form) throw new HttpError(404, "Formulário não encontrado.");
  return { ...mapForm(form), questions: await getQuestions(env, id) };
}

async function uniqueSlug(env: Env, base: string, ignoreId?: string) {
  let slug = slugify(base);
  for (let i = 0; i < 20; i++) {
    const hit = await env.DB.prepare("SELECT id FROM forms WHERE slug = ?").bind(slug).first<{ id: string }>();
    if (!hit || hit.id === ignoreId) return slug;
    slug = `${slugify(base).slice(0, 33)}-${Math.random().toString(36).slice(2, 7)}`;
  }
  throw new HttpError(500, "Não foi possível gerar um link único.");
}

forms.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT f.*,
       (SELECT COUNT(*) FROM questions q WHERE q.form_id = f.id) AS question_count,
       (SELECT COUNT(*) FROM submissions s WHERE s.form_id = f.id) AS submission_count
     FROM forms f ORDER BY f.created_at DESC`
  ).all<FormRow & { question_count: number; submission_count: number }>();
  return c.json<FormSummary[]>(results.map((f) => ({ ...mapForm(f), question_count: f.question_count, submission_count: f.submission_count })));
});

forms.get("/:id", async (c) => c.json(await loadForm(c.env, c.req.param("id"))));

async function save(c: Context<AppEnv>, id?: string) {
  const env = c.env;
  const isNew = !id;
  const body = await parseBody(c, formSchema);
  // IDs repetidos (ex.: pergunta duplicada) recebem um novo id
  const seen = new Set<string>();
  for (const q of body.questions) {
    if (seen.has(q.id)) q.id = uuid();
    seen.add(q.id);
  }
  const t = now();
  const stmts: D1PreparedStatement[] = [];
  if (id) {
    const existing = await env.DB.prepare("SELECT slug FROM forms WHERE id = ?").bind(id).first<{ slug: string }>();
    if (!existing) throw new HttpError(404, "Formulário não encontrado.");
    const slug = body.slug ? await uniqueSlug(env, body.slug, id) : existing.slug;
    stmts.push(
      env.DB.prepare("UPDATE forms SET slug=?, title=?, description=?, success_message=?, active=?, cover_image=?, end_image=?, updated_at=? WHERE id=?")
        .bind(slug, body.title, body.description, body.success_message, body.active ? 1 : 0, body.cover_image, body.end_image, t, id),
      env.DB.prepare("DELETE FROM questions WHERE form_id = ?").bind(id)
    );
  } else {
    id = uuid();
    const slug = await uniqueSlug(env, body.slug || body.title);
    stmts.push(
      env.DB.prepare("INSERT INTO forms (id, slug, title, description, success_message, active, cover_image, end_image, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .bind(id, slug, body.title, body.description, body.success_message, body.active ? 1 : 0, body.cover_image, body.end_image, t, t)
    );
  }
  body.questions.forEach((q, i) =>
    stmts.push(
      env.DB.prepare("INSERT INTO questions (id, form_id, position, type, label, help, required, config) VALUES (?,?,?,?,?,?,?,?)")
        .bind(q.id, id, i, q.type, q.label, q.help, q.required ? 1 : 0, JSON.stringify(q.config))
    )
  );
  await env.DB.batch(stmts);
  return c.json(await loadForm(env, id!), isNew ? 201 : 200);
}

forms.post("/", (c) => save(c));
forms.put("/:id", (c) => save(c, c.req.param("id")));

forms.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE form_id = ?").bind(id).first<number>("n");
  if (count) throw new HttpError(409, "Este formulário já tem pedidos. Desative-o em vez de excluir.");
  await c.env.DB.prepare("DELETE FROM forms WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});
