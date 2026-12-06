# Papeloteca — Briefings e quadro de pedidos

Sistema de briefing estilo Google Forms + kanban de pedidos, 100% na Cloudflare.

- **Admin** monta formulários (11 tipos de pergunta, incluindo upload de imagens), compartilha o link `/f/<slug>` e acompanha os pedidos num kanban com etapas próprias.
- **Cliente** preenche o briefing pelo celular ou computador e envia imagens de referência.
- **PWA**: o painel pode ser instalado (Android/desktop pelo prompt do navegador; iOS via Compartilhar → Adicionar à Tela de Início).

## Arquitetura

| Peça | Serviço Cloudflare | Uso |
|---|---|---|
| `src/worker.ts` | Workers | API REST, autenticação, rotas `/f/*` e `/files/*` |
| `public/` | Workers Static Assets | Painel (SPA, sem build), formulário público, PWA |
| `migrations/` | D1 (SQLite) | formulários, perguntas, etapas, pedidos, metadados de upload |
| imagens | R2 | arquivos enviados pelos clientes (privados, servidos só ao admin logado) |
| cron diário | Cron Triggers | apaga imagens enviadas que nunca viraram pedido (> 24 h) |

### Como funciona o upload de imagens

1. O cliente escolhe as imagens; o navegador **redimensiona/comprime** fotos grandes (máx. 2400 px, JPEG/WebP 85%), o que acelera o envio no 4G.
2. Cada imagem é enviada imediatamente (com barra de progresso) para `POST /api/public/forms/:slug/uploads`.
3. O Worker valida **tipo e assinatura binária** (JPG, PNG, WebP, GIF), tamanho (≤ 10 MB) e limite por IP, e grava no **R2**. Retorna um id.
4. Ao enviar o formulário, os ids são vinculados ao pedido. Imagens órfãs são apagadas pelo cron.
5. No painel, as imagens são servidas por `/files/:id`, apenas com sessão de admin.

> Na escala de um estúdio, isso cabe com folga no plano gratuito do R2 (10 GB, sem custo de saída).

## Rodar localmente

```bash
npm install
cp .dev.vars.example .dev.vars   # defina ADMIN_PASSWORD
npm run db:migrate:local
npm run dev                      # http://localhost:8787  (formulário: /f/briefing)
```

## Publicar na Cloudflare

```bash
npx wrangler login
npx wrangler d1 create briefing          # copie o database_id para wrangler.jsonc
npx wrangler r2 bucket create briefing-uploads
npm run db:migrate:remote
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put SESSION_SECRET   # string aleatória longa
npm run deploy
```

Depois, opcionalmente, ligue um domínio próprio em *Workers → Settings → Domains & Routes*.

## Dados iniciais

A migração cria 6 etapas padrão (Novo pedido → Em análise → Aguardando cliente → Em produção → Revisão → Concluído) e um formulário “Briefing de projeto” em `/f/briefing`. Tudo é editável no painel.

## Design system

Linguagem visual inspirada no Airbnb, escrita **mobile first** (`public/assets/styles.css`):
tokens de cor/raio/sombra em `:root`, breakpoints 744/950/1128/1440, barra de abas inferior no mobile e navegação no topo a partir de 744 px, sheets que viram modais no desktop, áreas de toque ≥ 44 px, modo escuro automático e `prefers-reduced-motion`.

Para aplicar a identidade visual da marca, troque `--brand`, `--brand-strong`, `--brand-gradient`, `--brand-soft` e `--font` no topo do CSS, e os ícones em `public/icons/`.

## Segurança

- Sessão do admin em cookie `HttpOnly; Secure; SameSite=Strict` assinado com HMAC.
- Verificação de origem em requisições que alteram dados.
- Limite por IP: 60 uploads e 10 envios por hora; honeypot anti-bot.
- Imagens privadas, com `nosniff` e CSP restritiva.

Melhorias sugeridas: proteger `/` com Cloudflare Access (login por e-mail/SSO, vários admins) e adicionar Turnstile ao formulário público se houver spam.
