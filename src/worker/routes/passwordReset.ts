/**
 * "Esqueci minha senha" (público).
 * - POST /forgot  { email }           → sempre a mesma resposta, exista a conta ou não
 * - POST /check   { token }           → o link ainda vale? (para a tela mostrar o e-mail ou "Pedir outro link")
 * - POST /reset   { token, password } → grava a senha nova, derruba as outras sessões e entra neste aparelho
 * O token (32 bytes aleatórios) vai no fragmento do link (/redefinir-senha#token=…), que não chega a logs de servidor;
 * no banco fica só o SHA-256 dele. Vale 30 minutos e uma única vez.
 */
import { Hono } from "hono";
import type { AppEnv, Env } from "../env";
import { ipHash, refreshSession, setPassword, toUser } from "../auth";
import { emailConfigured, passwordResetEmail, sendEmail } from "../email";
import { HttpError, b64url, now, parseBody, sha256 } from "../http";
import { forgotSchema, resetPasswordSchema, resetTokenSchema } from "../schemas";

const TTL_MS = 30 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_PER_IP = 5;
const MAX_PER_EMAIL = 3;
export const FORGOT_MESSAGE = "Se esse e-mail tiver uma conta, enviamos um link para criar uma senha nova. Ele vale por 30 minutos.";
const GONE = "Este link expirou ou já foi usado. Peça outro para criar a sua senha nova.";

export const passwordReset = new Hono<AppEnv>();

passwordReset.post("/forgot", async (c) => {
  const { email } = await parseBody(c, forgotSchema);
  const t = now();
  const ip = await ipHash(c);
  const emailHash = (await sha256(`reset|${email}`)).slice(0, 32);
  const db = c.env.DB;

  const counts = await db.prepare(
    `SELECT SUM(ip_hash = ?1) AS by_ip, SUM(email_hash = ?2) AS by_email FROM password_reset_requests WHERE created_at > ?3`
  ).bind(ip, emailHash, t - HOUR_MS).first<{ by_ip: number | null; by_email: number | null }>();
  if ((counts?.by_ip ?? 0) >= MAX_PER_IP) throw new HttpError(429, "Muitos pedidos seguidos. Tente de novo daqui a pouco.");

  await db.batch([
    db.prepare("INSERT INTO password_reset_requests (ip_hash, email_hash, created_at) VALUES (?,?,?)").bind(ip, emailHash, t),
    db.prepare("DELETE FROM password_reset_requests WHERE created_at < ?").bind(t - 24 * HOUR_MS),
  ]);

  // Acima do limite por e-mail não manda nada, mas responde igual (não revela quem tem conta)
  if ((counts?.by_email ?? 0) < MAX_PER_EMAIL) {
    const user = await db.prepare("SELECT id, name, email FROM users WHERE email = ?").bind(email).first<{ id: string; name: string; email: string }>();
    if (user) c.executionCtx.waitUntil(sendLink(c.env, new URL(c.req.url).origin, user));
  }
  return c.json({ message: FORGOT_MESSAGE });
});

async function sendLink(env: Env, origin: string, user: { id: string; name: string; email: string }) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const t = now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM password_resets WHERE user_id = ?").bind(user.id), // links anteriores deixam de valer
    env.DB.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at, created_at) VALUES (?,?,?,?)")
      .bind(await sha256(token), user.id, t + TTL_MS, t),
  ]);
  const link = `${origin}/redefinir-senha#token=${token}`;
  if (!emailConfigured(env)) {
    // Desenvolvimento local, sem BREVO_API_KEY: o link aparece no console do Worker
    console.log(`[redefinir-senha] ${user.email}: ${link}`);
    return;
  }
  await sendEmail(env, { to: user.email, toName: user.name, ...passwordResetEmail(origin, user.name, link) });
}

const findValid = async (env: Env, token: string) =>
  env.DB.prepare(
    `SELECT r.token_hash, u.id, u.email, u.name FROM password_resets r JOIN users u ON u.id = r.user_id
     WHERE r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > ?`
  ).bind(await sha256(token), now()).first<{ token_hash: string; id: string; email: string; name: string }>();

passwordReset.post("/check", async (c) => {
  const { token } = await parseBody(c, resetTokenSchema);
  const row = await findValid(c.env, token);
  if (!row) throw new HttpError(410, GONE);
  return c.json({ email: row.email });
});

passwordReset.post("/reset", async (c) => {
  const { token, password } = await parseBody(c, resetPasswordSchema);
  const row = await findValid(c.env, token);
  if (!row) throw new HttpError(410, GONE);
  // Marca como usado antes de gravar: um segundo envio do mesmo link não passa
  const used = await c.env.DB.prepare("UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL").bind(now(), row.token_hash).run();
  if (!used.meta.changes) throw new HttpError(410, GONE);
  await setPassword(c.env, row.id, password, false); // sobe a versão da sessão: os outros aparelhos saem
  await c.env.DB.prepare("DELETE FROM password_resets WHERE user_id = ? AND token_hash <> ?").bind(row.id, row.token_hash).run();
  await refreshSession(c, row.id); // entra neste aparelho
  const user = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(row.id).first<Parameters<typeof toUser>[0]>();
  return c.json({ user: toUser(user!) });
});
