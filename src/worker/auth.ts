import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { User } from "../shared/types";
import type { AppEnv, Env } from "./env";
import { HttpError, b64url, b64urlDecode, now, sha256, uuid } from "./http";

const COOKIE = "briefing_session";
const TTL_S = 60 * 60 * 24 * 14; // 14 dias
const enc = new TextEncoder();

// ---------- Senhas
// PBKDF2-SHA256 com sal aleatório. Iterações moderadas: o plano gratuito do Workers limita a CPU a ~10 ms.
const PBKDF2_ITERATIONS = 10_000;

async function pbkdf2(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
}

export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${b64url(salt.buffer)}$${b64url(hash)}`;
}

async function verifyPassword(password: string, stored: string) {
  const [, iter, salt, hash] = stored.split("$");
  const got = await pbkdf2(password, b64urlDecode(salt), Number(iter));
  const want = b64urlDecode(hash);
  return got.byteLength === want.byteLength && crypto.subtle.timingSafeEqual(got, want);
}

async function equalsSecret(input: string, secret: string) {
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(input)), crypto.subtle.digest("SHA-256", enc.encode(secret))]);
  return crypto.subtle.timingSafeEqual(a, b);
}

/** Senha temporária legível (sem 0/O, 1/l/I), para o admin repassar ao usuário. */
export function temporaryPassword(length = 12) {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

// ---------- Usuários
type UserRow = { id: string; email: string; name: string; role: "admin" | "member"; password_hash: string; must_change_password: number; session_version: number; created_at: number };

export const toUser = (r: UserRow): User => ({
  id: r.id, email: r.email, name: r.name, role: r.role, must_change_password: !!r.must_change_password, created_at: r.created_at,
});

const findBy = (env: Env, col: "id" | "email", value: string) =>
  env.DB.prepare(`SELECT * FROM users WHERE ${col} = ?`).bind(value).first<UserRow>();

/**
 * Confere e-mail e senha. Primeiro acesso: com a tabela vazia, o e-mail digitado + o segredo
 * ADMIN_PASSWORD criam o primeiro administrador (que precisará definir a própria senha).
 */
export async function authenticate(env: Env, email: string, password: string): Promise<UserRow | null> {
  const row = await findBy(env, "email", email);
  if (row) return (await verifyPassword(password, row.password_hash)) ? row : null;

  const { n } = (await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first<{ n: number }>()) ?? { n: 0 };
  if (n === 0) {
    if (!env.ADMIN_PASSWORD) throw new HttpError(500, "ADMIN_PASSWORD não configurada.");
    if (!(await equalsSecret(password, env.ADMIN_PASSWORD))) return null;
    const t = now();
    const first: UserRow = {
      id: uuid(), email, name: email.split("@")[0], role: "admin",
      password_hash: await hashPassword(password), must_change_password: 1, session_version: 0, created_at: t,
    };
    await env.DB.prepare(
      "INSERT INTO users (id, email, name, role, password_hash, must_change_password, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)"
    ).bind(first.id, first.email, first.name, first.role, first.password_hash, 1, t, t).run();
    return first;
  }
  await hashPassword(password); // mesmo custo de quando o e-mail existe: não revela quais e-mails estão cadastrados
  return null;
}

/** Grava a senha nova e sobe a versão da sessão: todos os aparelhos conectados saem. */
export async function setPassword(env: Env, userId: string, password: string, mustChange: boolean) {
  await env.DB.prepare("UPDATE users SET password_hash = ?, must_change_password = ?, session_version = session_version + 1, updated_at = ? WHERE id = ?")
    .bind(await hashPassword(password), mustChange ? 1 : 0, now(), userId).run();
}

export { verifyPassword };

// ---------- Sessão
// Cookie "<userId>.<expira>.<assinatura>". A assinatura inclui a versão da sessão do usuário
// (sobe a cada troca de senha) e o hash da senha: trocar ou redefinir a senha desconecta todos os aparelhos.
/**
 * Chave das sessões: o segredo SESSION_SECRET, se existir; senão, uma chave aleatória
 * gerada uma única vez e guardada no D1 (assim o Worker funciona sem configurar segredos).
 */
let cachedSecret: string | null = null;
export async function sessionSecret(env: Env) {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (cachedSecret) return cachedSecret;
  const fresh = b64url(crypto.getRandomValues(new Uint8Array(32)).buffer);
  await env.DB.prepare("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('session_secret', ?)").bind(fresh).run();
  cachedSecret = (await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'session_secret'").first<string>("value")) ?? fresh;
  return cachedSecret;
}

type SessionKey = { id: string; password_hash: string; session_version: number };

async function sign(env: Env, user: SessionKey, exp: string) {
  const secret = await sessionSecret(env);
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(`${user.id}.${exp}.v${user.session_version}.${user.password_hash}`)));
}

export async function startSession(c: Context<AppEnv>, user: SessionKey) {
  const exp = String(Math.floor(now() / 1000) + TTL_S);
  setCookie(c, COOKIE, `${user.id}.${exp}.${await sign(c.env, user, exp)}`, {
    path: "/",
    httpOnly: true,
    sameSite: "Strict",
    secure: new URL(c.req.url).protocol === "https:",
    maxAge: TTL_S,
  });
}

/** Renova o cookie após trocar a senha (relê o hash novo). */
export async function refreshSession(c: Context<AppEnv>, userId: string) {
  const row = await findBy(c.env, "id", userId);
  if (row) await startSession(c, row);
}

export function endSession(c: Context<AppEnv>) {
  deleteCookie(c, COOKIE, { path: "/" });
}

async function sessionUser(c: Context<AppEnv>): Promise<UserRow | null> {
  const value = getCookie(c, COOKIE);
  if (!value) return null;
  const [id, exp, sig] = value.split(".");
  if (!id || !exp || !sig || Number(exp) * 1000 < now()) return null;
  const row = await findBy(c.env, "id", id);
  if (!row) return null;
  const want = b64urlDecode(await sign(c.env, row, exp));
  const got = b64urlDecode(sig);
  return got.byteLength === want.byteLength && crypto.subtle.timingSafeEqual(got, want) ? row : null;
}

/** Exige login. Com senha temporária, só libera /api/auth/* (o usuário precisa trocar a senha antes). */
export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const row = await sessionUser(c);
  if (!row) throw new HttpError(401, "Faça login para continuar.");
  if (row.must_change_password && !new URL(c.req.url).pathname.startsWith("/api/auth/")) {
    throw new HttpError(403, "Defina uma nova senha para continuar.");
  }
  c.set("user", toUser(row));
  await next();
};

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get("user")?.role !== "admin") throw new HttpError(403, "Só administradores podem fazer isso.");
  await next();
};

/** Hash do IP (não guardamos o IP em si) para limitar abuso no formulário público. */
export async function ipHash(c: Context<AppEnv>) {
  const ip = c.req.header("cf-connecting-ip") ?? "local";
  return (await sha256(`${ip}|${await sessionSecret(c.env)}`)).slice(0, 22);
}

// ---------- Links de uso único: convite, reset pelo admin e confirmações do Perfil
const DAY_MS = 24 * 60 * 60 * 1000;
/** invite/reset: 7 dias (a pessoa pode demorar a ver). Trocas pedidas pelo próprio usuário: 1 hora. */
const TOKEN_TTL_MS: Record<TokenKind, number> = { invite: 7 * DAY_MS, reset: 7 * DAY_MS, password: DAY_MS / 24, email: DAY_MS / 24 };
export type TokenKind = "invite" | "reset" | "password" | "email";

/** Cria um link de uso único e invalida os anteriores do mesmo usuário. Devolve o token cru. */
export async function createUserToken(env: Env, userId: string, kind: TokenKind, data: string | null = null) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(24)).buffer);
  const t = now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM user_tokens WHERE user_id = ?").bind(userId),
    env.DB.prepare("INSERT INTO user_tokens (token_hash, user_id, kind, data, expires_at, created_at) VALUES (?,?,?,?,?,?)")
      .bind(await sha256(token), userId, kind, data, t + TOKEN_TTL_MS[kind], t),
  ]);
  return token;
}

/** Usuário dono de um link ainda válido (não usado e não vencido). */
export async function tokenUser(env: Env, token: string) {
  return env.DB.prepare(
    `SELECT u.*, t.kind, t.data, t.token_hash FROM user_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ? AND t.used_at IS NULL AND t.expires_at > ?`
  ).bind(await sha256(token), now()).first<UserRow & { kind: TokenKind; data: string | null; token_hash: string }>();
}

export async function markTokenUsed(env: Env, tokenHash: string) {
  await env.DB.prepare("UPDATE user_tokens SET used_at = ? WHERE token_hash = ?").bind(now(), tokenHash).run();
}

/** Senha impossível de adivinhar: bloqueia o login até a pessoa criar a própria senha pelo link. */
export const unusablePassword = () => hashPassword(b64url(crypto.getRandomValues(new Uint8Array(32)).buffer));
