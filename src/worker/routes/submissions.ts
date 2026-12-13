import { Hono } from "hono";
import type { AppEnv } from "../env";
import { HttpError, now, parseBody } from "../http";
import { getSubmissionDetail, mapSubmissionSummary } from "../db";
import { deleteFiles } from "../files";
import { moveSchema, patchSubmissionSchema } from "../schemas";

export const submissions = new Hono<AppEnv>();

submissions.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT s.id, s.form_id, f.title AS form_title, s.column_id, s.position, s.title, s.client_name, s.client_email,
            s.notes, s.created_at, s.updated_at,
            (SELECT COUNT(*) FROM uploads u WHERE u.submission_id = s.id) AS image_count
     FROM submissions s JOIN forms f ON f.id = s.form_id
     ORDER BY s.position`
  ).all<Parameters<typeof mapSubmissionSummary>[0]>();
  return c.json(results.map(mapSubmissionSummary));
});

submissions.get("/:id", async (c) => {
  const s = await getSubmissionDetail(c.env, c.req.param("id"));
  if (!s) throw new HttpError(404, "Pedido não encontrado.");
  return c.json(s);
});

submissions.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await parseBody(c, patchSubmissionSchema);
  const sets: string[] = [];
  const values: unknown[] = [];
  if (body.title !== undefined) { sets.push("title = ?"); values.push(body.title); }
  if (body.notes !== undefined) { sets.push("notes = ?"); values.push(body.notes); }
  sets.push("updated_at = ?");
  values.push(now(), id);
  const r = await c.env.DB.prepare(`UPDATE submissions SET ${sets.join(", ")} WHERE id = ?`).bind(...values).run();
  if (!r.meta.changes) throw new HttpError(404, "Pedido não encontrado.");
  return c.json(await getSubmissionDetail(c.env, id));
});

/** Move um card para outra etapa/posição e renumera a etapa de destino. */
submissions.post("/:id/move", async (c) => {
  const id = c.req.param("id");
  const { column_id, index } = await parseBody(c, moveSchema);
  const db = c.env.DB;
  const [col, exists] = await Promise.all([
    db.prepare("SELECT id FROM columns WHERE id = ?").bind(column_id).first(),
    db.prepare("SELECT id FROM submissions WHERE id = ?").bind(id).first(),
  ]);
  if (!col) throw new HttpError(404, "Etapa não encontrada.");
  if (!exists) throw new HttpError(404, "Pedido não encontrado.");
  const { results } = await db.prepare("SELECT id FROM submissions WHERE column_id = ? AND id != ? ORDER BY position")
    .bind(column_id, id).all<{ id: string }>();
  const ids = results.map((r) => r.id);
  ids.splice(Math.min(index, ids.length), 0, id);
  const t = now();
  await db.batch(
    ids.map((sid, i) =>
      sid === id
        ? db.prepare("UPDATE submissions SET column_id = ?, position = ?, updated_at = ? WHERE id = ?").bind(column_id, i, t, sid)
        : db.prepare("UPDATE submissions SET position = ? WHERE id = ?").bind(i, sid)
    )
  );
  return c.json({ ok: true });
});

submissions.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const { results } = await c.env.DB.prepare("SELECT r2_key FROM uploads WHERE submission_id = ?").bind(id).all<{ r2_key: string }>();
  if (results.length) await deleteFiles(c.env, results.map((r) => r.r2_key));
  const r = await c.env.DB.prepare("DELETE FROM submissions WHERE id = ?").bind(id).run();
  if (!r.meta.changes) throw new HttpError(404, "Pedido não encontrado.");
  return c.json({ ok: true });
});
