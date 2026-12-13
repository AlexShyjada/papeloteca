import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, type APIRequestContext, type Page, request, test } from "@playwright/test";

/**
 * Fluxo "Esqueci minha senha", ponta a ponta, no servidor local.
 * Sem BREVO_API_KEY o Worker imprime o link no console; o teste lê esse console (E2E_DEV_LOG).
 */
const BASE = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "";
const DEV_LOG = process.env.E2E_DEV_LOG ?? "";
const GENERIC = "Se esse e-mail tiver uma conta, enviamos um link para criar uma senha nova. Ele vale por 30 minutos.";

const d1 = (sql: string) =>
  execFileSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "d1", "execute", "briefing", "--local", "--command", sql], { stdio: "pipe" });

/** Último link de redefinição impresso no console para este e-mail (espera até aparecer um novo). */
async function linkFor(email: string, after = ""): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const lines = readFileSync(DEV_LOG, "utf8").split(/\r?\n/).filter((l) => l.includes(`[redefinir-senha] ${email}:`));
    const link = lines.at(-1)?.split(": ").pop()?.trim();
    if (link && link !== after) return link;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Nenhum link novo no console para ${email}`);
}

/** Cria um usuário de teste com senha definida (pelo link de convite que a API devolve sem e-mail configurado). */
async function createUser(api: APIRequestContext, email: string, password: string) {
  const created = await api.post("/api/users", { data: { name: "Teste Redefinir", email, role: "member" } });
  expect(created.status()).toBe(201);
  const { link } = await created.json();
  const token = String(link).split("/convite/")[1];
  const accept = await (await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } })).post(`/api/auth/invite/${token}`, { data: { password } });
  expect(accept.status()).toBe(200);
}

async function login(page: Page, email: string, password: string) {
  await page.goto("/");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("navigation", { name: "Principal" }).first()).toBeVisible();
}

test.describe("Esqueci minha senha", () => {
  test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD || !DEV_LOG, "Defina E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD e E2E_DEV_LOG");

  let admin: APIRequestContext;
  test.beforeAll(async () => {
    d1("DELETE FROM password_reset_requests"); // zera os limites por IP/e-mail do ambiente local
    admin = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
    expect((await admin.post("/api/auth/login", { data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } })).status()).toBe(200);
  });

  test("pedir o link, redefinir, derrubar a sessão antiga e não reutilizar o link", async ({ page, browser }, info) => {
    const email = `redefinir.${info.project.name}.${Date.now()}@teste.com`;
    const oldPassword = "senha-antiga-123";
    const newPassword = "uma frase nova e longa";
    await createUser(admin, email, oldPassword);

    // Sessão antiga em outro "aparelho"
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await login(otherPage, email, oldPassword);
    expect((await otherPage.request.get("/api/auth/me")).status()).toBe(200);

    // Link "Esqueci minha senha" na tela de login
    await page.goto("/");
    await page.getByRole("link", { name: "Esqueci minha senha" }).click();
    await expect(page).toHaveURL(/\/esqueci-senha$/);
    await expect(page.getByRole("heading", { name: "Esqueceu a senha?" })).toBeVisible();

    // E-mail inexistente: mesma resposta
    await page.getByLabel("E-mail").fill(`ninguem.${Date.now()}@teste.com`);
    await page.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByText(GENERIC)).toBeVisible();

    // E-mail com conta: mesma resposta, e o link sai no console
    await page.goto("/esqueci-senha");
    await page.getByLabel("E-mail").fill(email);
    await page.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByText(GENERIC)).toBeVisible();
    const link = await linkFor(email);
    expect(link).toMatch(/\/redefinir-senha#token=[\w-]{40,}$/);

    // Abrir o link: o token sai da barra de endereço
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Crie uma senha nova" })).toBeVisible();
    await expect(page).toHaveURL(/\/redefinir-senha$/);
    await expect(page.getByText("Pelo menos 10 caracteres. Uma frase fácil de lembrar funciona bem.")).toBeVisible();

    // Mostrar/ocultar senha
    const next = page.getByLabel("Nova senha", { exact: true });
    await next.fill("curta");
    await expect(next).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Mostrar senha" }).first().click();
    await expect(next).toHaveAttribute("type", "text");

    // Senha curta é recusada, com foco no campo
    await page.getByLabel("Confirmar nova senha").fill("curta");
    await page.getByRole("button", { name: "Salvar nova senha" }).click();
    await expect(page.getByText("Use pelo menos 10 caracteres.")).toBeVisible();
    await expect(next).toBeFocused();
    await expect(next).toHaveAttribute("aria-invalid", "true");

    // O servidor também recusa senha curta
    const token = link.split("#token=")[1];
    const shortApi = await page.request.post("/api/auth/password-reset/reset", { data: { token, password: "curta" }, headers: { origin: BASE } });
    expect(shortApi.status()).toBe(422); // erro de validação no padrão da API

    // Redefinir
    await next.fill(newPassword);
    await page.getByLabel("Confirmar nova senha").fill(newPassword);
    await page.getByRole("button", { name: "Salvar nova senha" }).click();
    await expect(page.getByText("Senha alterada")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Principal" }).first()).toBeVisible();

    // A sessão antiga caiu; a senha antiga não vale mais; a nova vale
    expect((await otherPage.request.get("/api/auth/me")).status()).toBe(401);
    const anon = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
    expect((await anon.post("/api/auth/login", { data: { email, password: oldPassword } })).status()).toBe(401);
    expect((await anon.post("/api/auth/login", { data: { email, password: newPassword } })).status()).toBe(200);

    // O mesmo link não funciona de novo
    const again = await browser.newPage();
    await again.goto(link);
    await expect(again.getByRole("heading", { name: "Link indisponível" })).toBeVisible();
    await again.getByRole("link", { name: "Pedir outro link" }).click();
    await expect(again).toHaveURL(/\/esqueci-senha$/);
    await other.close();
  });

  test("link vencido mostra a mensagem e o botão de pedir outro", async ({ page }, info) => {
    const email = `vencido.${info.project.name}.${Date.now()}@teste.com`;
    await createUser(admin, email, "senha-qualquer-123");
    const anon = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
    expect((await anon.post("/api/auth/password-reset/forgot", { data: { email } })).status()).toBe(200);
    const link = await linkFor(email);

    d1(`UPDATE password_resets SET expires_at = 0 WHERE user_id = (SELECT id FROM users WHERE email = '${email}')`);

    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Link indisponível" })).toBeVisible();
    await expect(page.getByText(/expirou ou já foi usado/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Pedir outro link" })).toBeVisible();
  });

  test("pedir um link novo invalida o anterior", async ({ browser }, info) => {
    const email = `novo.${info.project.name}.${Date.now()}@teste.com`;
    await createUser(admin, email, "senha-qualquer-123");
    const anon = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
    await anon.post("/api/auth/password-reset/forgot", { data: { email } });
    const first = await linkFor(email);
    await anon.post("/api/auth/password-reset/forgot", { data: { email } });
    const second = await linkFor(email, first);
    expect(second).not.toBe(first);

    // Cada link em uma aba nova, como quando é aberto pelo e-mail
    const p1 = await browser.newPage();
    await p1.goto(first);
    await expect(p1.getByRole("heading", { name: "Link indisponível" })).toBeVisible();
    const p2 = await browser.newPage();
    await p2.goto(second);
    await expect(p2.getByRole("heading", { name: "Crie uma senha nova" })).toBeVisible();
  });

  test("limites: 3 links por e-mail e 5 pedidos por IP a cada hora", async ({}, info) => {
    d1("DELETE FROM password_reset_requests");
    const email = `limite.${info.project.name}.${Date.now()}@teste.com`;
    await createUser(admin, email, "senha-qualquer-123");
    const anon = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
    const ask = (e: string) => anon.post("/api/auth/password-reset/forgot", { data: { email: e } });
    const count = () => readFileSync(DEV_LOG, "utf8").split(/\r?\n/).filter((l) => l.includes(`[redefinir-senha] ${email}:`)).length;

    for (let i = 0; i < 4; i++) {
      const r = await ask(email);
      expect(r.status()).toBe(200);
      expect((await r.json()).message).toBe(GENERIC); // a 4ª também responde igual
    }
    await new Promise((r) => setTimeout(r, 1500));
    expect(count()).toBe(3); // só 3 links enviados

    expect((await ask(`outro.${Date.now()}@teste.com`)).status()).toBe(200); // 5º pedido do IP
    expect((await ask(`mais.${Date.now()}@teste.com`)).status()).toBe(429); // 6º: bloqueado
    d1("DELETE FROM password_reset_requests");
  });

  test.afterAll(async () => {
    d1("DELETE FROM users WHERE email LIKE 'redefinir.%@teste.com' OR email LIKE 'vencido.%@teste.com' OR email LIKE 'novo.%@teste.com' OR email LIKE 'limite.%@teste.com'");
    d1("DELETE FROM password_reset_requests");
  });
});
