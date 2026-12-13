# Papeloteca — Briefings e quadro de pedidos

Sistema de briefing estilo Google Forms + kanban de pedidos, 100% na Cloudflare.

- **Admin** monta formulários (11 tipos de pergunta, incluindo upload de imagens), compartilha o link `/f/<slug>` e acompanha os pedidos num kanban com etapas próprias.
- **Cliente** preenche o briefing pelo celular ou computador e envia imagens de referência.
- **PWA**: o painel pode ser instalado (Android/desktop pelo prompt do navegador; iOS via Compartilhar → Adicionar à Tela de Início).

## Stack

- **Front-end:** React 19 + TypeScript, Vite, React Router 7, TanStack Query (atualizações otimistas), dnd-kit (arrastar com mouse, toque e teclado), CSS Modules.
- **API:** Hono + Zod (mensagens de validação em pt-BR), rodando num Cloudflare Worker.
- **Dados:** D1 (SQLite) e Workers KV (imagens). Tudo no plano gratuito da Cloudflare, sem cartão.

## Arquitetura

| Peça | Serviço Cloudflare | Uso |
|---|---|---|
| `src/worker/` | Workers | API (Hono), autenticação, rotas `/f/*` e `/files/*`, cron |
| `src/client/admin/` | Workers Static Assets | Painel (SPA React, instalável como PWA) |
| `src/client/public/` | Workers Static Assets | Formulário público do cliente (bundle separado e leve, ~5 KB gzip) |
| `src/shared/` | — | Tipos compartilhados entre front-end e API |
| `migrations/` | D1 (SQLite) | formulários, perguntas, etapas, pedidos, metadados de upload |
| imagens | Workers KV | arquivos enviados pelos clientes (privados, servidos só ao admin logado) |
| cron diário | Cron Triggers | apaga imagens enviadas que nunca viraram pedido (> 24 h) |

### Como funciona o upload de imagens

1. O cliente escolhe as imagens; o navegador **redimensiona/comprime** fotos grandes (máx. 2400 px, JPEG/WebP 85%), o que acelera o envio no 4G.
2. Cada imagem é enviada imediatamente (com barra de progresso) para `POST /api/public/forms/:slug/uploads`.
3. O Worker valida **tipo e assinatura binária** (JPG, PNG, WebP, GIF), tamanho (≤ 10 MB) e limite por IP, e grava no **Workers KV**. Retorna um id.
4. Ao enviar o formulário, os ids são vinculados ao pedido. Imagens órfãs são apagadas pelo cron.
5. No painel, as imagens são servidas por `/files/:id`, apenas com sessão de admin.

> Na escala de um estúdio, isso cabe no plano gratuito do KV (1 GB, 1.000 gravações e 1.000 exclusões por dia, até 25 MB por arquivo). O R2 foi descartado porque exige cartão mesmo no plano grátis. A coluna `uploads.r2_key` manteve o nome por compatibilidade, mas guarda a chave do KV.

## Rodar localmente

```bash
npm install
cp .dev.vars.example .dev.vars   # defina ADMIN_PASSWORD (senha do primeiro acesso)
npm run db:migrate:local
npm run dev                      # http://localhost:5173  (formulário: /f/briefing)
npm run typecheck                # front-end e Worker
```

O `npm run dev` usa o plugin da Cloudflare para Vite: o Worker, o D1 e o KV rodam localmente (Miniflare) com hot reload do React.

## Publicar na Cloudflare

```bash
npx wrangler login
npx wrangler d1 create briefing          # copie o database_id para wrangler.jsonc
npx wrangler kv namespace create FILES    # copie o id para wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put ADMIN_PASSWORD   # senha do primeiro acesso (ver “Usuários”)
npx wrangler secret put SESSION_SECRET   # string aleatória longa
npm run deploy                           # vite build + wrangler deploy
```

O endereço fica **https://pedidos.papeloteca.workers.dev**: `pedidos` é o nome do Worker (`wrangler.jsonc`) e `papeloteca` é o subdomínio *workers.dev* da conta (*Workers & Pages → Account details → Subdomain*). Trocar o subdomínio muda o endereço de **todos** os Workers da conta.

Depois, opcionalmente, ligue um domínio próprio em *Workers → Settings → Domains & Routes*.

## Dados iniciais

As migrações criam o fluxo de pedidos com orçamento e o formulário “Topo de bolo de papel” em `/f/briefing` (tema, ocasião, nome e idade, tipo de topo, elementos impressos, cores, acabamentos, formato e tamanho do bolo, referências, **data de entrega**, forma de receber e WhatsApp). O cliente não precisa dar nome ao pedido: o card no quadro recebe o título “<tema> · <nome do cliente>”. Tudo é editável no painel.

Novo pedido → Montando orçamento → Orçamento em avaliação → Pedido aprovado → Pedido em produção → Aguardando retirada, e a coluna **Cancelados**.

Na etapa *Orçamento em avaliação*, o pedido mostra **Aprovou** / **Reprovou**: aprovado vai para *Pedido aprovado*; reprovado vai para *Cancelados* (com “Desfazer”). Essas três etapas são marcadas pelo campo `role` da tabela `columns` (`quote_review`, `approved`, `canceled`), então podem ser renomeadas sem quebrar o fluxo.

## Estoque

Em `/estoque` o admin cadastra itens com foto (opcional) e escolhe o tipo:

| Tipo | Campos | Conta mostrada |
|---|---|---|
| **Insumo** (papel, tinta, fita…) | quantidade total, quantos já foram usados, valor do pacote | custo por unidade, quanto resta e o valor do que sobrou; avisa “Acabando” com 20% ou menos |
| **Bem durável** (impressora, guilhotina…) | quantidade, quantos usos já teve, valor, em quantos usos precisa se pagar | quanto cobrar por uso, quantos usos faltam para se pagar e quanto falta recuperar |

O botão **+1 uso** em cada item registra o uso na hora (com “Desfazer”). As contas ficam em `stockMetrics()` (`src/shared/types.ts`), usadas pela API e pela tela. As fotos ficam no KV em `stock/<item>/…` e só o admin consegue abrir.

## Tema claro e escuro

No menu da conta (ícone de pessoa) o admin escolhe **Igual ao aparelho**, **Claro** ou **Escuro**. A escolha fica salva no aparelho (`localStorage`) e vale também para o formulário público aberto nele. Um script pequeno no `<head>` de `index.html` e `form.html` aplica o tema antes de desenhar a tela, sem piscar. As cores do modo escuro ficam em `:root[data-theme="dark"]` (`src/client/styles/tokens.css`); a lógica está em `src/client/lib/theme.ts`.

## Design system

Duas linguagens, uma identidade (cores e tipografia da marca são as mesmas):

- **Celular (< 744 px): Material Design 3** — navigation bar com indicador em pílula, top app bar, FAB estendido, abas roláveis para as etapas do quadro, bottom sheet com alça e arrastar para fechar, diálogo em tela cheia, snackbar com “Desfazer”, campos *outlined*, chips, switch M3, *state layers*, alvos de toque de 48 dp, botão voltar do Android fecha o detalhe do pedido e vibração ao arrastar.
- **Desktop (≥ 744 px): Airbnb** — navegação no topo, busca em pílula, cards com sombra suave, modais centralizados, botões em gradiente; breakpoints 744/950/1128/1440.

Os estilos são escritos **mobile first**: a base de cada componente (`src/client/ui/*.module.css`) é M3, e o bloco `@media (min-width: 744px)` aplica o Airbnb. Os tokens ficam em `src/client/styles/tokens.css`; os papéis M3 (`--m3-primary`, `--m3-surface-container`, …) são derivados da marca, então trocar a identidade muda os dois mundos de uma vez.

Para aplicar a identidade visual, troque `--brand`, `--brand-strong`, `--brand-gradient`, `--brand-soft` e `--font` em `tokens.css`, e os ícones em `public/icons/`.

Acessibilidade: arrastar pelo teclado (Espaço levanta, setas movem, Espaço solta, Enter abre) com anúncios em português, foco gerenciado em diálogos e validações, resumo de erros com `role="alert"`, modo escuro automático e `prefers-reduced-motion`.

## Segurança

- Sessão do admin em cookie `HttpOnly; Secure; SameSite=Strict` assinado com HMAC.
- Verificação de origem em requisições que alteram dados.
- Limite por IP: 60 uploads e 10 envios por hora; honeypot anti-bot.
- Imagens privadas, com `nosniff` e CSP restritiva.

## Usuários e login

O painel tem usuários com **e-mail e senha** (tabela `users`, senhas em PBKDF2-SHA256 com sal).

- **Primeiro acesso:** com a tabela vazia, entre com **o seu e-mail + o valor de `ADMIN_PASSWORD`**. Isso cria o primeiro administrador e pede uma senha nova; depois disso o `ADMIN_PASSWORD` deixa de servir para entrar.
- **Papéis:** *Administrador* (cria usuários, edita papéis, reseta senhas e remove contas) e *Membro* (usa quadro, formulários e etapas).
- **Criar usuário / resetar senha:** o sistema gera uma senha temporária, mostrada uma única vez, com botão “Copiar acesso”. No primeiro login a pessoa é obrigada a definir a própria senha (a API bloqueia o resto até isso acontecer).
- **Sessões:** cookie assinado por usuário que inclui o hash da senha — trocar ou resetar a senha desconecta os outros aparelhos daquela pessoa.
- Cada um troca a própria senha em **Conta → Alterar senha**. Não há e-mail de recuperação (sem serviço de e-mail no plano grátis): quem esquecer pede a um administrador para resetar.

Melhoria sugerida: adicionar Turnstile ao formulário público se houver spam.
