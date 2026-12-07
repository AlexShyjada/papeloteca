import { Hono } from "hono";
import { type Client, type ClientDetail, type ClientOrder, isCPF, isPhoneBR, onlyDigits } from "../../shared/types";
import type { AppEnv } from "../env";
import { HttpError, now, parseBody } from "../http";
import { clientPatchSchema } from "../schemas";

/** Clientes (um por e-mail), com total de pedidos e data do último pedido. */
export const clients = new Hono<AppEnv>();

const SELECT = `
  SELECT c.id, c.name, c.email, c.phone, c.cpf, c.notes, c.created_at,
         COUNT(s.id) AS order_count, MAX(s.created_at) AS last_order_at, MIN(s.created_at) AS first_order_at
  FROM clients c LEFT JOIN submissions s ON s.client_id = c.id`;

clients.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(`${SELECT} GROUP BY c.id ORDER BY order_count DESC, last_order_at DESC`).all<Client>();
  return c.json(results);
});

async function load(db: D1Database, id: string): Promise<ClientDetail> {
  const client = await db.prepare(`${SELECT} WHERE c.id = ? GROUP BY c.id`).bind(id).first<Client>();
  if (!client) throw new HttpError(404, "Cliente não encontrado.");
  const { results: orders } = await db.prepare(
    `SELECT s.id, s.title, f.title AS form_title, col.name AS column_name, col.color AS column_color, s.created_at
     FROM submissions s JOIN forms f ON f.id = s.form_id JOIN columns col ON col.id = s.column_id
     WHERE s.client_id = ? ORDER BY s.created_at DESC`
  ).bind(id).all<ClientOrder>();
  return { ...client, orders };
}

clients.get("/:id", async (c) => c.json(await load(c.env.DB, c.req.param("id"))));

clients.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await parseBody(c, clientPatchSchema);
  const errors: Record<string, string> = {};
  if (body.phone !== undefined && body.phone && !isPhoneBR(body.phone)) errors.phone = "Telefone inválido (com DDD).";
  if (body.cpf !== undefined && body.cpf && !isCPF(body.cpf)) errors.cpf = "CPF inválido.";
  if (Object.keys(errors).length) throw new HttpError(422, Object.values(errors)[0], { fields: errors });
  const sets: string[] = [];
  const values: unknown[] = [];
  if (body.name !== undefined) { sets.push("name = ?"); values.push(body.name); }
  if (body.phone !== undefined) { sets.push("phone = ?"); values.push(onlyDigits(body.phone)); }
  if (body.cpf !== undefined) { sets.push("cpf = ?"); values.push(body.cpf ? onlyDigits(body.cpf) : null); }
  if (body.notes !== undefined) { sets.push("notes = ?"); values.push(body.notes); }
  sets.push("updated_at = ?");
  const r = await c.env.DB.prepare(`UPDATE clients SET ${sets.join(", ")} WHERE id = ?`).bind(...values, now(), id).run();
  if (!r.meta.changes) throw new HttpError(404, "Cliente não encontrado.");
  return c.json(await load(c.env.DB, id));
});
