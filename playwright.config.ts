import { defineConfig, devices } from "@playwright/test";

/**
 * Testes de ponta a ponta contra o servidor local (npm run dev em http://localhost:5173).
 * Variáveis (veja e2e/README.md): E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD e E2E_DEV_LOG.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173", locale: "pt-BR", trace: "retain-on-failure" },
  projects: [
    { name: "celular", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
});
