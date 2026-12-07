# Onboarding (apresentação antes do login)

Carrossel de 4 passos mostrado na tela de login, **uma vez por aparelho**, antes do formulário de e-mail e senha.

| Passo | Conteúdo | Mini-tela |
|---|---|---|
| 1 | Boas-vindas: "Do briefing à entrega, num lugar só" | pilha de briefings com selo "Entregue" |
| 2 | Formulários: monte uma vez, envie por link ou QR | pergunta com opções e imagens |
| 3 | Quadro: cada briefing vira um card (dica de arrastar) | mini-kanban com card sendo arrastado |
| 4 | Clientes e equipe | lista com Frequente / Esfriando / Sumida e "Convidar equipe" |

Referências (Mobbin): Superlist e Netflix (carrossel com CTA fixo e "Pular" sempre visível), Notion (dica de gesto com mini-tela),
Asana (tela dividida no desktop com prévia do produto), YouTube Studio e Raycast (boas-vindas curtas antes do login).

- **Celular (Material 3):** tela cheia, indicador em segmentos, "Pular" no topo, ilustração em container de 28dp, botão principal de 52px embaixo, deslizar entre passos.
- **Desktop:** tela dividida, texto e controles à esquerda, mini-tela à direita.
- **Acessibilidade:** `aria-roledescription` carrossel/slide, foco no título a cada passo, setas ← → no teclado, ilustrações `aria-hidden`, `prefers-reduced-motion`.
- **Sem dependências:** usa só os tokens (com valores de reserva) e não importa componentes de `ui/`.

## Integração na tela de login (3 trechos em `LoginPage.tsx`)

```tsx
import { Onboarding } from "./onboarding/Onboarding";
import { useOnboardingGate } from "./onboarding/onboarding";

// dentro do componente, depois dos outros hooks:
const onboarding = useOnboardingGate();
if (onboarding.show) return <Onboarding onDone={onboarding.finish} />;

// no formulário, abaixo do botão de entrar (link discreto para rever):
<button type="button" onClick={onboarding.replay}>Ver apresentação</button>
```

- Rever a qualquer momento: `/?apresentacao`.
- Mostrar de novo para todos depois de mudar o conteúdo: troque a versão da chave em `onboarding.ts` (`papeloteca:onboarding:v1` → `v2`).
- Quem já está logado não vê o onboarding (a tela de login nem aparece).

## Fotos do palco

As fotos de fundo de cada passo foram geradas no Magnific (flat lay de papelaria em fundo rosa, sem texto) e ficam em `public/onboarding/<passo>-640.webp` e `-1280.webp` (`boas-vindas`, `formulario`, `quadro`, `clientes`). A mini-tela do produto fica por cima da foto. No modo escuro a foto é escurecida com `filter`.

O passo 2 mostra a pergunta obrigatória **Data de entrega**, que todo formulário tem.
