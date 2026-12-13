import { type Context, Hono } from "hono";
import { type Answer, IMAGE_TYPES, isCPF, isPhoneBR, MAX_UPLOAD_BYTES, onlyDigits, type PublicFormData } from "../../shared/types";
import type { AppEnv } from "../env";
import { HttpError, isEmail, isUrl, now, parseBody, uuid } from "../http";
import { type FormRow, getQuestions } from "../db";
import { ipHash } from "../auth";
import { publicSubmissionSchema } from "../schemas";
import { briefingCopyEmail, sendEmail } from "../email";
import { putFile } from "../files";

const UPLOADS_PER_IP_PER_HOUR = 60;
const SUBMISSIONS_PER_IP_PER_HOUR = 10;

/** Confere a assinatura binária do arquivo (não confiamos só no Content-Type). */
export const MAGIC: Record<(typeof IMAGE_TYPES)[number], (b: Uint8Array) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/gif": (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46,
  "image/webp": (b) =>
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
};
export const isImageType = (t: string): t is keyof typeof MAGIC => t in MAGIC;

export const publicApi = new Hono<AppEnv>();

async function activeForm(c: Context<AppEnv>) {
  const form = await c.env.DB.prepare("SELECT * FROM forms WHERE slug = ? AND active = 1").bind(c.req.param("slug")).first<FormRow>();
  if (!form) throw new HttpError(404, "Formulário não encontrado ou desativado.");
  return form;
}

async function rateLimit(c: Context<AppEnv>, table: "uploads" | "submissions", hash: string, limit: number) {
  const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ip_hash = ? AND created_at > ?`)
    .bind(hash, now() - 3600_000)
    .first<number>("n");
  if ((n ?? 0) >= limit) throw new HttpError(429, "Muitas tentativas. Tente novamente em alguns minutos.");
}

publicApi.get("/forms/:slug", async (c) => {
  const form = await activeForm(c);
  return c.json<PublicFormData>({
    title: form.title,
    description: form.description,
    cover_image: form.cover_image,
    end_image: form.end_image,
    questions: await getQuestions(c.env, form.id),
    limits: { max_upload_bytes: MAX_UPLOAD_BYTES, image_types: [...IMAGE_TYPES] },
  });
});

publicApi.post("/forms/:slug/uploads", async (c) => {
  const form = await activeForm(c);
  const contentType = (c.req.header("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!isImageType(contentType)) throw new HttpError(415, "Formato não suportado. Use JPG, PNG, WebP ou GIF.");
  if (Number(c.req.header("content-length") ?? 0) > MAX_UPLOAD_BYTES) throw new HttpError(413, "Imagem maior que 10 MB.");
  const hash = await ipHash(c);
  await rateLimit(c, "uploads", hash, UPLOADS_PER_IP_PER_HOUR);

  const buf = new Uint8Array(await c.req.arrayBuffer());
  if (!buf.byteLength) throw new HttpError(422, "Arquivo vazio.");
  if (buf.byteLength > MAX_UPLOAD_BYTES) throw new HttpError(413, "Imagem maior que 10 MB.");
  if (!MAGIC[contentType](buf)) throw new HttpError(415, "O conteúdo do arquivo não corresponde a uma imagem válida.");

  const id = uuid();
  let filename = "";
  try { filename = decodeURIComponent(c.req.header("x-filename") ?? "").slice(0, 200); } catch { /* nome inválido: ignora */ }
  const key = `uploads/${form.id}/${id}`;
  await putFile(c.env, key, buf);
  await c.env.DB.prepare(
    "INSERT INTO uploads (id, form_id, submission_id, r2_key, content_type, size, filename, ip_hash, created_at) VALUES (?,?,NULL,?,?,?,?,?,?)"
  ).bind(id, form.id, key, contentType, buf.byteLength, filename, hash, now()).run();
  return c.json({ id, size: buf.byteLength, content_type: contentType }, 201);
});

publicApi.post("/forms/:slug/submissions", async (c) => {
  const form = await activeForm(c);
  const hash = await ipHash(c);
  await rateLimit(c, "submissions", hash, SUBMISSIONS_PER_IP_PER_HOUR);
  const body = await parseBody(c, publicSubmissionSchema);

  // Honeypot: campo invisível que só robôs preenchem. Finge sucesso.
  if (body.website) return c.json({ ok: true, message: form.success_message }, 201);

  const errors: Record<string, string> = {};
  if (body.client_name.split(/\s+/).filter(Boolean).length < 2) errors.client_name = "Informe seu nome completo.";
  if (!isEmail(body.client_email)) errors.client_email = "Informe um e-mail válido.";
  if (!isPhoneBR(body.client_phone)) errors.client_phone = "Informe um telefone com DDD.";
  if (body.client_cpf && !isCPF(body.client_cpf)) errors.client_cpf = "CPF inválido.";

  const questions = await getQuestions(c.env, form.id);
  const answers: Answer[] = [];
  const uploadIds: string[] = [];

  for (const q of questions) {
    const v = body.answers[q.id];
    const empty = v == null || v === "" || (Array.isArray(v) && v.length === 0);
    const push = (value: Answer["value"]) => answers.push({ question_id: q.id, label: q.label, type: q.type, value });
    if (empty) {
      if (q.required) errors[q.id] = "Resposta obrigatória.";
      push(null);
      continue;
    }
    const s = String(v).trim();
    const choices = q.config.choices ?? [];
    switch (q.type) {
      case "short_text":
      case "phone":
        push(s.slice(0, 500));
        break;
      case "long_text":
        push(s.slice(0, 10000));
        break;
      case "email":
        if (!isEmail(s)) errors[q.id] = "E-mail inválido.";
        push(s);
        break;
      case "url":
        if (!isUrl(s)) errors[q.id] = "Link inválido (comece com https://).";
        push(s);
        break;
      case "number":
        if (!Number.isFinite(Number(v))) errors[q.id] = "Número inválido.";
        push(Number(v));
        break;
      case "date":
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) errors[q.id] = "Data inválida.";
        push(s);
        break;
      case "single_choice":
      case "dropdown":
        if (!choices.includes(s)) errors[q.id] = "Opção inválida.";
        push(s);
        break;
      case "multiple_choice": {
        const list = (Array.isArray(v) ? v : [v]).map(String);
        if (list.some((x) => !choices.includes(x))) errors[q.id] = "Opção inválida.";
        push(list);
        break;
      }
      case "images": {
        const ids = (Array.isArray(v) ? v : [v]).map(String).slice(0, 50);
        if (ids.length > (q.config.max_files ?? 5)) errors[q.id] = `Máximo de ${q.config.max_files} imagens.`;
        uploadIds.push(...ids);
        push(ids);
        break;
      }
    }
  }

  if (uploadIds.length) {
    const { results } = await c.env.DB.prepare(
      `SELECT id FROM uploads WHERE id IN (${uploadIds.map(() => "?").join(",")}) AND form_id = ? AND submission_id IS NULL`
    ).bind(...uploadIds, form.id).all<{ id: string }>();
    const valid = new Set(results.map((r) => r.id));
    for (const a of answers) {
      if (a.type === "images" && Array.isArray(a.value) && a.value.some((id) => !valid.has(id))) {
        errors[a.question_id] = "Uma das imagens expirou. Envie-a novamente.";
      }
    }
  }

  if (Object.keys(errors).length) throw new HttpError(422, "Revise os campos destacados.", { fields: errors });

  const firstColumn = await c.env.DB.prepare("SELECT id FROM columns ORDER BY position LIMIT 1").first<string>("id");
  if (!firstColumn) throw new HttpError(500, "Nenhuma etapa configurada no quadro.");
  const minPos = await c.env.DB.prepare("SELECT COALESCE(MIN(position), 0) AS m FROM submissions WHERE column_id = ?").bind(firstColumn).first<number>("m");

  // Título do card: o que o cliente mandou, ou a primeira resposta curta (ex.: tema da festa) + nome
  const firstShort = answers.find((a) => a.type === "short_text" && typeof a.value === "string" && a.value)?.value as string | undefined;
  const title = (body.title || `${firstShort || form.title} · ${body.client_name}`).slice(0, 200);

  const id = uuid();
  const t = now();
  // Cliente: um por e-mail; cada envio atualiza nome e telefone (e o CPF, se informado)
  const email = body.client_email.toLowerCase();
  const clientId = await c.env.DB.prepare(
    `INSERT INTO clients (id, name, email, phone, cpf, notes, created_at, updated_at) VALUES (?,?,?,?,?,'',?,?)
     ON CONFLICT(email) DO UPDATE SET name = excluded.name, phone = excluded.phone, cpf = COALESCE(excluded.cpf, clients.cpf), updated_at = excluded.updated_at
     RETURNING id`
  ).bind(uuid(), body.client_name, email, onlyDigits(body.client_phone), body.client_cpf ? onlyDigits(body.client_cpf) : null, t, t).first<string>("id");
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO submissions (id, form_id, column_id, position, title, client_name, client_email, client_id, answers, notes, ip_hash, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,'',?,?,?)`
    ).bind(id, form.id, firstColumn, (minPos ?? 0) - 1, title, body.client_name, email, clientId, JSON.stringify(answers), hash, t, t),
    ...uploadIds.map((uid) => c.env.DB.prepare("UPDATE uploads SET submission_id = ? WHERE id = ?").bind(id, uid)),
  ]);
  const message = form.success_message || "Briefing enviado com sucesso!";
  // Cópia do briefing para o cliente, em segundo plano (não atrasa a resposta)
  const mail = briefingCopyEmail(new URL(c.req.url).origin, { formTitle: form.title, clientName: body.client_name, orderTitle: title, message, answers, endImage: form.end_image, createdAt: t });
  c.executionCtx.waitUntil(sendEmail(c.env, { to: email, toName: body.client_name, ...mail }));
  return c.json({ ok: true, message }, 201);
});
