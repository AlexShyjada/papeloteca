# Testes de ponta a ponta (Playwright)

Rodam contra o servidor local, em tamanho de celular (Pixel 7) e de desktop.

## Preparar (uma vez)

```powershell
npx playwright install chromium
```

## Rodar

1. Deixe o servidor local aberto em outro terminal, **gravando o console num arquivo**. Sem `BREVO_API_KEY`, o Worker imprime ali o link de redefinição de senha, e o teste lê o link desse arquivo:

   ```powershell
   npm run dev *> dev.log
   ```

2. Em outro terminal, informe uma conta de administrador do banco local e o arquivo do console, e rode:

   ```powershell
   $env:E2E_ADMIN_EMAIL = "seu-admin@exemplo.com"
   $env:E2E_ADMIN_PASSWORD = "senha-do-admin-local"
   $env:E2E_DEV_LOG = "dev.log"
   npm run test:e2e
   ```

Os testes criam usuários `*@teste.com`, mexem só no banco **local** (zeram os limites de pedidos e vencem um link) e apagam esses usuários no fim.

## O que é testado (`redefinir-senha.spec.ts`)

- Link "Esqueci minha senha" no login; mesma resposta para e-mail com e sem conta.
- Abrir o link: o token sai da barra de endereço; regra da senha visível; mostrar/ocultar.
- Senha curta recusada na tela (com foco no campo) e na API.
- Redefinir: aviso "Senha alterada", sessão antiga derrubada, senha antiga deixa de valer.
- O mesmo link não funciona de novo; link vencido mostra "Pedir outro link"; pedir um link novo invalida o anterior.
- Limites: 3 links por e-mail e 5 pedidos por IP por hora.
