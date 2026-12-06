/**
 * Papeloteca Briefing — Cloudflare Worker
 * API (D1 + R2) para formulários de briefing, kanban de pedidos e upload de imagens.
 */

export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  ASSETS: Fetcher;
  ADMIN_PASSWORD: string;
  SESSION_SECRET?: string;
}

// ---------------------------------------------------------------- constantes

const SESSION_COOKIE = "briefing_session";
const SESSION_TTL_S = 60 * 60 * 24 * 14; // 14 dias
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB por imagem
const UPLOADS_PER_IP_PER_HOUR = 60;
const SUBMISSIONS_PER_IP_PER_HOUR = 10;
const ORPHAN_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

const QUESTION_TYPES = [
  "short_text",
  "long_text",
  "single_choice",
  "multiple_choice",
  "dropdown",
  "date",
  "number",
  "email",
  "phone",
  "url",
  "images",
] as const;
type QuestionType = (typeof QUESTION_TYPES)[number];

const COLUMN_COLORS = ["gray", "blue", "teal", "green", "yellow", "orange", "red", "purple"];

const IMAGE_TYPES: Record<string, (b: Uint8Array) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/gif": (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46,
  "image/webp": (b) =>
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
};

// ---------------------------------------------------------------- utilidades

class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

const now = () => Date.now();
const uuid = () => crypto.randomUUID();
const enc = new TextEncoder();

async function readJson<T = any>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "JSON inválido.");
  }
}

function str(v: unknown, max: number, field: string, required = false): string {
  const s = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
  if (required && !s) throw new HttpError(422, `Campo obrigatório: ${field}.`);
  if (s.length > max) throw new HttpError(422, `${field} excede ${max} caracteres.`);
  return s;
}

function slugify(s: string) {
  return (
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "formulario"
  );
}

function b64url(buf: ArrayBuffer) {
  let s = "";
  for (const byte of new Uint8Array(buf)) s += String.fromCharCode(byte);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(s: string) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function sha256(s: string) {
  return b64url(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

async function ipHash(req: Request, env: Env) {
  const ip = req.headers.get("cf-connecting-ip") ?? "local";
  return (await sha256(`${ip}|${env.SESSION_SECRET ?? env.ADMIN_PASSWORD}`)).slice(0, 22);
}

const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const isUrl = (s: string) => {
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
};

// ---------------------------------------------------------------- sessão (admin)

async function hmacKey(env: Env) {
  const secret = env.SESSION_SECRET || env.ADMIN_PASSWORD;
  if (!secret) throw new HttpError(500, "Configure ADMIN_PASSWORD (wrangler secret put ADMIN_PASSWORD).");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function createSession(env: Env) {
  const exp = String(Math.floor(now() / 1000) + SESSION_TTL_S);
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(exp));
  return `${exp}.${b64url(sig)}`;
}

async function isAuthenticated(req: Request, env: Env) {
  const cookie = req.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  if (!match) return false;
  const [exp, sig] = match[1].split(".");
  if (!exp || !sig || Number(exp) * 1000 < now()) return false;
  try {
    return await crypto.subtle.verify("HMAC", await hmacKey(env), b64urlDecode(sig), enc.encode(exp));
  } catch {
    return false;
  }
}

function sessionCookie(value: string, maxAge: number, req: Request) {
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

async function passwordMatches(input: string, env: Env) {
  if (!env.ADMIN_PASSWORD) throw new HttpError(500, "ADMIN_PASSWORD não configurada.");
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(input)),
    crypto.subtle.digest("SHA-256", enc.encode(env.ADMIN_PASSWORD)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------- mapeadores

type FormRow = { id: string; slug: string; title: string; description: string; success_message: string; active: number; created_at: number; updated_at: number };
type QuestionRow = { id: string; form_id: string; position: number; type: QuestionType; label: string; help: string; required: number; config: string };

const mapForm = (f: FormRow) => ({ ...f, active: !!f.active });
const mapQuestion = (q: QuestionRow) => ({
  id: q.id,
  type: q.type,
  label: q.label,
  help: q.help,
  required: !!q.required,
  config: JSON.parse(q.config || "{}"),
});

function mapSubmission(s: any, uploadCount?: number) {
  return {
    id: s.id,
    form_id: s.form_id,
    form_title: s.form_title,
    column_id: s.column_id,
    position: s.position,
    title: s.title,
    client_name: s.client_name,
    client_email: s.client_email,
    notes: s.notes,
    created_at: s.created_at,
    updated_at: s.updated_at,
    ...(s.answers ? { answers: JSON.parse(s.answers) } : {}),
    ...(uploadCount !== undefined ? { image_count: uploadCount } : {}),
  };
}

async function getQuestions(env: Env, formId: string) {
  const { results } = await env.DB.prepare("SELECT * FROM questions WHERE form_id = ? ORDER BY position").bind(formId).all<QuestionRow>();
  return results.map(mapQuestion);
}

function normalizeQuestion(raw: any, index: number) {
  const type = raw?.type as QuestionType;
  if (!QUESTION_TYPES.includes(type)) throw new HttpError(422, `Pergunta ${index + 1}: tipo inválido.`);
  const label = str(raw.label, 300, `Pergunta ${index + 1}`, true);
  const help = str(raw.help, 600, `Ajuda da pergunta ${index + 1}`);
  const config: Record<string, unknown> = {};
  if (["single_choice", "multiple_choice", "dropdown"].includes(type)) {
    const choices = (Array.isArray(raw.config?.choices) ? raw.config.choices : [])
      .map((c: unknown) => str(c, 200, "Opção"))
      .filter(Boolean);
    const unique = [...new Set(choices)];
    if (unique.length < 1) throw new HttpError(422, `Pergunta ${index + 1} (“${label}”): adicione ao menos uma opção.`);
    if (unique.length > 50) throw new HttpError(422, `Pergunta ${index + 1}: máximo de 50 opções.`);
    config.choices = unique;
  }
  if (type === "images") {
    const n = Math.round(Number(raw.config?.max_files ?? 5));
    config.max_files = Math.min(Math.max(Number.isFinite(n) ? n : 5, 1), 20);
  }
  return {
    id: typeof raw.id === "string" && /^[\w-]{1,64}$/.test(raw.id) ? raw.id : uuid(),
    type,
    label,
    help,
    required: !!raw.required,
    config,
  };
}

// ---------------------------------------------------------------- handlers: auth

async function login(req: Request, env: Env) {
  const body = await readJson<{ password?: string }>(req);
  if (!(await passwordMatches(String(body.password ?? ""), env))) {
    await new Promise((r) => setTimeout(r, 600)); // desacelera tentativas de força bruta
    throw new HttpError(401, "Senha incorreta.");
  }
  return json({ ok: true }, 200, { "set-cookie": sessionCookie(await createSession(env), SESSION_TTL_S, req) });
}

const logout = (req: Request) => json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0, req) });

// ---------------------------------------------------------------- handlers: formulários

async function listForms(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT f.*,
       (SELECT COUNT(*) FROM questions q WHERE q.form_id = f.id) AS question_count,
       (SELECT COUNT(*) FROM submissions s WHERE s.form_id = f.id) AS submission_count
     FROM forms f ORDER BY f.created_at DESC`
  ).all<FormRow & { question_count: number; submission_count: number }>();
  return json(results.map((f) => ({ ...mapForm(f), question_count: f.question_count, submission_count: f.submission_count })));
}

async function getForm(env: Env, id: string) {
  const form = await env.DB.prepare("SELECT * FROM forms WHERE id = ?").bind(id).first<FormRow>();
  if (!form) throw new HttpError(404, "Formulário não encontrado.");
  return json({ ...mapForm(form), questions: await getQuestions(env, id) });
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

async function saveForm(req: Request, env: Env, id?: string) {
  const body = await readJson(req);
  const title = str(body.title, 200, "Título", true);
  const description = str(body.description, 2000, "Descrição");
  const success = str(body.success_message, 1000, "Mensagem de sucesso");
  const active = body.active === undefined ? 1 : body.active ? 1 : 0;
  const rawQuestions = Array.isArray(body.questions) ? body.questions : [];
  if (rawQuestions.length > 100) throw new HttpError(422, "Máximo de 100 perguntas.");
  const questions = rawQuestions.map(normalizeQuestion);
  const ids = new Set<string>();
  for (const q of questions) {
    if (ids.has(q.id)) q.id = uuid();
    ids.add(q.id);
  }

  const t = now();
  const stmts: D1PreparedStatement[] = [];
  let slug: string;

  if (id) {
    const existing = await env.DB.prepare("SELECT * FROM forms WHERE id = ?").bind(id).first<FormRow>();
    if (!existing) throw new HttpError(404, "Formulário não encontrado.");
    slug = body.slug ? await uniqueSlug(env, str(body.slug, 40, "Link"), id) : existing.slug;
    stmts.push(
      env.DB.prepare("UPDATE forms SET slug=?, title=?, description=?, success_message=?, active=?, updated_at=? WHERE id=?")
        .bind(slug, title, description, success, active, t, id),
      env.DB.prepare("DELETE FROM questions WHERE form_id = ?").bind(id)
    );
  } else {
    id = uuid();
    slug = await uniqueSlug(env, body.slug || title);
    stmts.push(
      env.DB.prepare("INSERT INTO forms (id, slug, title, description, success_message, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(id, slug, title, description, success, active, t, t)
    );
  }
  questions.forEach((q: ReturnType<typeof normalizeQuestion>, i: number) =>
    stmts.push(
      env.DB.prepare("INSERT INTO questions (id, form_id, position, type, label, help, required, config) VALUES (?,?,?,?,?,?,?,?)")
        .bind(q.id, id, i, q.type, q.label, q.help, q.required ? 1 : 0, JSON.stringify(q.config))
    )
  );
  await env.DB.batch(stmts);
  return getForm(env, id!);
}

async function deleteForm(env: Env, id: string) {
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE form_id = ?").bind(id).first<number>("n");
  if (count) throw new HttpError(409, "Este formulário já tem pedidos. Desative-o em vez de excluir.");
  await env.DB.prepare("DELETE FROM forms WHERE id = ?").bind(id).run();
  return json({ ok: true });
}

// ---------------------------------------------------------------- handlers: colunas

async function listColumns(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT c.*, (SELECT COUNT(*) FROM submissions s WHERE s.column_id = c.id) AS card_count
     FROM columns c ORDER BY c.position`
  ).all();
  return json(results);
}

function columnColor(v: unknown) {
  return COLUMN_COLORS.includes(String(v)) ? String(v) : "gray";
}

async function createColumn(req: Request, env: Env) {
  const body = await readJson(req);
  const name = str(body.name, 60, "Nome da etapa", true);
  const max = await env.DB.prepare("SELECT COALESCE(MAX(position), -1) AS m FROM columns").first<number>("m");
  const id = uuid();
  await env.DB.prepare("INSERT INTO columns (id, name, color, position, created_at) VALUES (?,?,?,?,?)")
    .bind(id, name, columnColor(body.color), (max ?? -1) + 1, now())
    .run();
  return json({ id }, 201);
}

async function updateColumn(req: Request, env: Env, id: string) {
  const body = await readJson(req);
  const name = str(body.name, 60, "Nome da etapa", true);
  const r = await env.DB.prepare("UPDATE columns SET name = ?, color = ? WHERE id = ?").bind(name, columnColor(body.color), id).run();
  if (!r.meta.changes) throw new HttpError(404, "Etapa não encontrada.");
  return json({ ok: true });
}

async function reorderColumns(req: Request, env: Env) {
  const { order } = await readJson<{ order: string[] }>(req);
  if (!Array.isArray(order)) throw new HttpError(422, "order deve ser uma lista de ids.");
  await env.DB.batch(order.map((id, i) => env.DB.prepare("UPDATE columns SET position = ? WHERE id = ?").bind(i, String(id))));
  return json({ ok: true });
}

async function deleteColumn(req: Request, env: Env, id: string) {
  const moveTo = new URL(req.url).searchParams.get("move_to");
  const total = await env.DB.prepare("SELECT COUNT(*) AS n FROM columns").first<number>("n");
  if ((total ?? 0) <= 1) throw new HttpError(409, "O quadro precisa de pelo menos uma etapa.");
  const cards = await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE column_id = ?").bind(id).first<number>("n");
  const stmts: D1PreparedStatement[] = [];
  if (cards) {
    if (!moveTo || moveTo === id) throw new HttpError(409, "Escolha para qual etapa mover os pedidos desta coluna.", { needs_move: true });
    const target = await env.DB.prepare("SELECT id FROM columns WHERE id = ?").bind(moveTo).first();
    if (!target) throw new HttpError(404, "Etapa de destino não encontrada.");
    const maxPos = await env.DB.prepare("SELECT COALESCE(MAX(position), 0) AS m FROM submissions WHERE column_id = ?").bind(moveTo).first<number>("m");
    stmts.push(
      env.DB.prepare("UPDATE submissions SET column_id = ?, position = position + ? + 1, updated_at = ? WHERE column_id = ?")
        .bind(moveTo, maxPos ?? 0, now(), id)
    );
  }
  stmts.push(env.DB.prepare("DELETE FROM columns WHERE id = ?").bind(id));
  await env.DB.batch(stmts);
  return json({ ok: true });
}

// ---------------------------------------------------------------- handlers: pedidos (admin)

async function listSubmissions(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT s.id, s.form_id, f.title AS form_title, s.column_id, s.position, s.title, s.client_name, s.client_email,
            s.notes, s.created_at, s.updated_at,
            (SELECT COUNT(*) FROM uploads u WHERE u.submission_id = s.id) AS image_count
     FROM submissions s JOIN forms f ON f.id = s.form_id
     ORDER BY s.position`
  ).all<any>();
  return json(results.map((s) => mapSubmission(s, s.image_count)));
}

async function getSubmission(env: Env, id: string) {
  const s = await env.DB.prepare(
    "SELECT s.*, f.title AS form_title FROM submissions s JOIN forms f ON f.id = s.form_id WHERE s.id = ?"
  ).bind(id).first<any>();
  if (!s) throw new HttpError(404, "Pedido não encontrado.");
  const { results: files } = await env.DB.prepare(
    "SELECT id, content_type, size, filename FROM uploads WHERE submission_id = ? ORDER BY created_at"
  ).bind(id).all();
  return json({ ...mapSubmission(s), files });
}

async function updateSubmission(req: Request, env: Env, id: string) {
  const body = await readJson(req);
  const sets: string[] = [];
  const values: unknown[] = [];
  if (body.title !== undefined) { sets.push("title = ?"); values.push(str(body.title, 200, "Título", true)); }
  if (body.notes !== undefined) { sets.push("notes = ?"); values.push(str(body.notes, 20000, "Notas")); }
  if (!sets.length) throw new HttpError(422, "Nada para atualizar.");
  sets.push("updated_at = ?");
  values.push(now(), id);
  const r = await env.DB.prepare(`UPDATE submissions SET ${sets.join(", ")} WHERE id = ?`).bind(...values).run();
  if (!r.meta.changes) throw new HttpError(404, "Pedido não encontrado.");
  return getSubmission(env, id);
}

/** Move um card para outra coluna/posição e renumera a coluna de destino. */
async function moveSubmission(req: Request, env: Env, id: string) {
  const { column_id, index } = await readJson<{ column_id: string; index: number }>(req);
  const col = await env.DB.prepare("SELECT id FROM columns WHERE id = ?").bind(String(column_id)).first();
  if (!col) throw new HttpError(404, "Etapa não encontrada.");
  const exists = await env.DB.prepare("SELECT id FROM submissions WHERE id = ?").bind(id).first();
  if (!exists) throw new HttpError(404, "Pedido não encontrado.");
  const { results } = await env.DB.prepare(
    "SELECT id FROM submissions WHERE column_id = ? AND id != ? ORDER BY position"
  ).bind(column_id, id).all<{ id: string }>();
  const ids = results.map((r) => r.id);
  const at = Math.max(0, Math.min(Number.isFinite(Number(index)) ? Number(index) : ids.length, ids.length));
  ids.splice(at, 0, id);
  const t = now();
  await env.DB.batch(
    ids.map((sid, i) =>
      sid === id
        ? env.DB.prepare("UPDATE submissions SET column_id = ?, position = ?, updated_at = ? WHERE id = ?").bind(column_id, i, t, sid)
        : env.DB.prepare("UPDATE submissions SET position = ? WHERE id = ?").bind(i, sid)
    )
  );
  return json({ ok: true });
}

async function deleteSubmission(env: Env, id: string) {
  const { results } = await env.DB.prepare("SELECT r2_key FROM uploads WHERE submission_id = ?").bind(id).all<{ r2_key: string }>();
  if (results.length) await env.BUCKET.delete(results.map((r) => r.r2_key));
  const r = await env.DB.prepare("DELETE FROM submissions WHERE id = ?").bind(id).run();
  if (!r.meta.changes) throw new HttpError(404, "Pedido não encontrado.");
  return json({ ok: true });
}

async function serveFile(env: Env, id: string) {
  const row = await env.DB.prepare("SELECT * FROM uploads WHERE id = ?").bind(id).first<any>();
  if (!row) throw new HttpError(404, "Arquivo não encontrado.");
  const obj = await env.BUCKET.get(row.r2_key);
  if (!obj) throw new HttpError(404, "Arquivo não encontrado.");
  const filename = (row.filename || "imagem").replace(/[^\w.\- ]/g, "_");
  return new Response(obj.body, {
    headers: {
      "content-type": row.content_type,
      "content-length": String(row.size),
      "cache-control": "private, max-age=86400",
      "content-disposition": `inline; filename="${filename}"`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      etag: obj.httpEtag,
    },
  });
}

// ---------------------------------------------------------------- handlers: público

async function getPublicForm(env: Env, slug: string) {
  const form = await env.DB.prepare("SELECT * FROM forms WHERE slug = ? AND active = 1").bind(slug).first<FormRow>();
  if (!form) throw new HttpError(404, "Formulário não encontrado ou desativado.");
  return form;
}

async function publicForm(env: Env, slug: string) {
  const form = await getPublicForm(env, slug);
  return json({
    title: form.title,
    description: form.description,
    questions: await getQuestions(env, form.id),
    limits: { max_upload_bytes: MAX_UPLOAD_BYTES, image_types: Object.keys(IMAGE_TYPES) },
  });
}

async function rateLimit(env: Env, table: "uploads" | "submissions", hash: string, limit: number) {
  const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ip_hash = ? AND created_at > ?`)
    .bind(hash, now() - 3600_000)
    .first<number>("n");
  if ((n ?? 0) >= limit) throw new HttpError(429, "Muitas tentativas. Tente novamente em alguns minutos.");
}

async function publicUpload(req: Request, env: Env, slug: string) {
  const form = await getPublicForm(env, slug);
  const contentType = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!IMAGE_TYPES[contentType]) throw new HttpError(415, "Formato não suportado. Use JPG, PNG, WebP ou GIF.");
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_UPLOAD_BYTES) throw new HttpError(413, "Imagem maior que 10 MB.");
  const hash = await ipHash(req, env);
  await rateLimit(env, "uploads", hash, UPLOADS_PER_IP_PER_HOUR);

  const buf = new Uint8Array(await req.arrayBuffer());
  if (!buf.byteLength) throw new HttpError(422, "Arquivo vazio.");
  if (buf.byteLength > MAX_UPLOAD_BYTES) throw new HttpError(413, "Imagem maior que 10 MB.");
  if (!IMAGE_TYPES[contentType](buf)) throw new HttpError(415, "O conteúdo do arquivo não corresponde a uma imagem válida.");

  const id = uuid();
  const filename = decodeURIComponent(req.headers.get("x-filename") ?? "").slice(0, 200);
  const key = `uploads/${form.id}/${id}`;
  await env.BUCKET.put(key, buf, { httpMetadata: { contentType }, customMetadata: { filename } });
  await env.DB.prepare(
    "INSERT INTO uploads (id, form_id, submission_id, r2_key, content_type, size, filename, ip_hash, created_at) VALUES (?,?,NULL,?,?,?,?,?,?)"
  ).bind(id, form.id, key, contentType, buf.byteLength, filename, hash, now()).run();
  return json({ id, size: buf.byteLength, content_type: contentType }, 201);
}

async function publicSubmit(req: Request, env: Env, slug: string) {
  const form = await getPublicForm(env, slug);
  const hash = await ipHash(req, env);
  await rateLimit(env, "submissions", hash, SUBMISSIONS_PER_IP_PER_HOUR);
  const body = await readJson(req);

  // Honeypot anti-bot: campo invisível que humanos não preenchem
  if (body.website) return json({ ok: true, message: form.success_message }, 201);

  const errors: Record<string, string> = {};
  const clientName = str(body.client_name, 120, "Nome");
  const clientEmail = str(body.client_email, 200, "E-mail");
  const title = str(body.title, 200, "Nome do pedido");
  if (!clientName) errors.client_name = "Informe seu nome.";
  if (!isEmail(clientEmail)) errors.client_email = "Informe um e-mail válido.";
  if (!title) errors.title = "Dê um nome para o pedido.";

  const questions = await getQuestions(env, form.id);
  const raw = (body.answers ?? {}) as Record<string, unknown>;
  const answers: any[] = [];
  const uploadIds: string[] = [];

  for (const q of questions) {
    let v = raw[q.id];
    let value: unknown = null;
    const empty = v == null || v === "" || (Array.isArray(v) && v.length === 0);
    if (empty) {
      if (q.required) errors[q.id] = "Resposta obrigatória.";
      answers.push({ question_id: q.id, label: q.label, type: q.type, value: null });
      continue;
    }
    switch (q.type) {
      case "short_text":
      case "phone":
        value = String(v).trim().slice(0, 500);
        break;
      case "long_text":
        value = String(v).trim().slice(0, 10000);
        break;
      case "email":
        value = String(v).trim();
        if (!isEmail(value as string)) errors[q.id] = "E-mail inválido.";
        break;
      case "url":
        value = String(v).trim();
        if (!isUrl(value as string)) errors[q.id] = "Link inválido (comece com https://).";
        break;
      case "number":
        value = Number(v);
        if (!Number.isFinite(value)) errors[q.id] = "Número inválido.";
        break;
      case "date":
        value = String(v);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value as string)) errors[q.id] = "Data inválida.";
        break;
      case "single_choice":
      case "dropdown":
        value = String(v);
        if (!q.config.choices.includes(value)) errors[q.id] = "Opção inválida.";
        break;
      case "multiple_choice":
        value = (Array.isArray(v) ? v : [v]).map(String);
        if ((value as string[]).some((c) => !q.config.choices.includes(c))) errors[q.id] = "Opção inválida.";
        break;
      case "images": {
        const ids = (Array.isArray(v) ? v : [v]).map(String).slice(0, 50);
        if (ids.length > q.config.max_files) errors[q.id] = `Máximo de ${q.config.max_files} imagens.`;
        value = ids;
        uploadIds.push(...ids);
        break;
      }
    }
    answers.push({ question_id: q.id, label: q.label, type: q.type, value });
  }

  if (uploadIds.length) {
    const placeholders = uploadIds.map(() => "?").join(",");
    const { results } = await env.DB.prepare(
      `SELECT id FROM uploads WHERE id IN (${placeholders}) AND form_id = ? AND submission_id IS NULL`
    ).bind(...uploadIds, form.id).all<{ id: string }>();
    const valid = new Set(results.map((r) => r.id));
    for (const a of answers) {
      if (a.type === "images" && Array.isArray(a.value) && a.value.some((id: string) => !valid.has(id))) {
        errors[a.question_id] = "Uma das imagens expirou. Envie-a novamente.";
      }
    }
  }

  if (Object.keys(errors).length) throw new HttpError(422, "Revise os campos destacados.", { fields: errors });

  const firstColumn = await env.DB.prepare("SELECT id FROM columns ORDER BY position LIMIT 1").first<string>("id");
  if (!firstColumn) throw new HttpError(500, "Nenhuma etapa configurada no quadro.");
  const minPos = await env.DB.prepare("SELECT COALESCE(MIN(position), 0) AS m FROM submissions WHERE column_id = ?").bind(firstColumn).first<number>("m");

  const id = uuid();
  const t = now();
  const stmts = [
    env.DB.prepare(
      `INSERT INTO submissions (id, form_id, column_id, position, title, client_name, client_email, answers, notes, ip_hash, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,'',?,?,?)`
    ).bind(id, form.id, firstColumn, (minPos ?? 0) - 1, title, clientName, clientEmail, JSON.stringify(answers), hash, t, t),
    ...uploadIds.map((uid) => env.DB.prepare("UPDATE uploads SET submission_id = ? WHERE id = ?").bind(id, uid)),
  ];
  await env.DB.batch(stmts);
  return json({ ok: true, message: form.success_message || "Briefing enviado com sucesso!" }, 201);
}

// ---------------------------------------------------------------- roteador

type Handler = (req: Request, env: Env, params: string[]) => Promise<Response> | Response;
type Route = [method: string, pattern: RegExp, handler: Handler, isPublic?: boolean];

const ID = "([\\w-]{1,64})";
const routes: Route[] = [
  ["POST", /^\/api\/auth\/login$/, (r, e) => login(r, e), true],
  ["POST", /^\/api\/auth\/logout$/, (r) => logout(r), true],
  ["GET", /^\/api\/auth\/me$/, () => json({ ok: true })],

  ["GET", new RegExp(`^/api/public/forms/${ID}$`), (r, e, [slug]) => publicForm(e, slug), true],
  ["POST", new RegExp(`^/api/public/forms/${ID}/uploads$`), (r, e, [slug]) => publicUpload(r, e, slug), true],
  ["POST", new RegExp(`^/api/public/forms/${ID}/submissions$`), (r, e, [slug]) => publicSubmit(r, e, slug), true],

  ["GET", /^\/api\/forms$/, (r, e) => listForms(e)],
  ["POST", /^\/api\/forms$/, (r, e) => saveForm(r, e)],
  ["GET", new RegExp(`^/api/forms/${ID}$`), (r, e, [id]) => getForm(e, id)],
  ["PUT", new RegExp(`^/api/forms/${ID}$`), (r, e, [id]) => saveForm(r, e, id)],
  ["DELETE", new RegExp(`^/api/forms/${ID}$`), (r, e, [id]) => deleteForm(e, id)],

  ["GET", /^\/api\/columns$/, (r, e) => listColumns(e)],
  ["POST", /^\/api\/columns$/, (r, e) => createColumn(r, e)],
  ["PUT", /^\/api\/columns\/order$/, (r, e) => reorderColumns(r, e)],
  ["PUT", new RegExp(`^/api/columns/${ID}$`), (r, e, [id]) => updateColumn(r, e, id)],
  ["DELETE", new RegExp(`^/api/columns/${ID}$`), (r, e, [id]) => deleteColumn(r, e, id)],

  ["GET", /^\/api\/submissions$/, (r, e) => listSubmissions(e)],
  ["GET", new RegExp(`^/api/submissions/${ID}$`), (r, e, [id]) => getSubmission(e, id)],
  ["PATCH", new RegExp(`^/api/submissions/${ID}$`), (r, e, [id]) => updateSubmission(r, e, id)],
  ["POST", new RegExp(`^/api/submissions/${ID}/move$`), (r, e, [id]) => moveSubmission(r, e, id)],
  ["DELETE", new RegExp(`^/api/submissions/${ID}$`), (r, e, [id]) => deleteSubmission(e, id)],

  ["GET", new RegExp(`^/files/${ID}$`), (r, e, [id]) => serveFile(e, id)],
];

async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  // Página pública do formulário: /f/<slug> -> form.html (o JS lê o slug da URL)
  if (req.method === "GET" && /^\/f\/[\w-]+\/?$/.test(path)) {
    return env.ASSETS.fetch(new Request(new URL("/form", url), { headers: req.headers }));
  }

  // Proteção CSRF simples para métodos que alteram dados: exige mesma origem
  if (!["GET", "HEAD"].includes(req.method)) {
    const origin = req.headers.get("origin");
    if (origin && origin !== url.origin) throw new HttpError(403, "Origem não permitida.");
  }

  for (const [method, pattern, handler, isPublic] of routes) {
    const m = path.match(pattern);
    if (!m) continue;
    if (method !== req.method) continue;
    if (!isPublic && !(await isAuthenticated(req, env))) throw new HttpError(401, "Faça login para continuar.");
    return handler(req, env, m.slice(1));
  }
  if (path.startsWith("/api/") || path.startsWith("/files/")) throw new HttpError(404, "Rota não encontrada.");
  return env.ASSETS.fetch(req);
}

async function cleanupOrphanUploads(env: Env) {
  const { results } = await env.DB.prepare(
    "SELECT id, r2_key FROM uploads WHERE submission_id IS NULL AND created_at < ? LIMIT 500"
  ).bind(now() - ORPHAN_UPLOAD_TTL_MS).all<{ id: string; r2_key: string }>();
  if (!results.length) return;
  await env.BUCKET.delete(results.map((r) => r.r2_key));
  await env.DB.batch(results.map((r) => env.DB.prepare("DELETE FROM uploads WHERE id = ?").bind(r.id)));
}

export default {
  async fetch(req, env): Promise<Response> {
    try {
      return await handle(req, env);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message, details: err.details }, err.status);
      console.error(err);
      return json({ error: "Erro interno. Tente novamente." }, 500);
    }
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(cleanupOrphanUploads(env));
  },
} satisfies ExportedHandler<Env>;
