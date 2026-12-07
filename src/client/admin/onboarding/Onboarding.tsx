import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { BoardArt, FormArt, PeopleArt, WelcomeArt } from "./Illustrations";
import s from "./Onboarding.module.css";

interface Slide {
  eyebrow: string;
  title: string;
  body: string;
  tip?: { touch: string; pointer: string };
  /** Foto de fundo do palco: /onboarding/<photo>-640.webp e -1280.webp (geradas no Magnific) */
  photo: string;
  art: ReactNode;
}

const SLIDES: Slide[] = [
  {
    eyebrow: "Boas-vindas",
    title: "Do briefing à entrega, num lugar só",
    body: "O cliente conta o que precisa, você acompanha cada pedido até a entrega — sem planilha, sem conversa perdida.",
    photo: "boas-vindas",
    art: <WelcomeArt />,
  },
  {
    eyebrow: "Formulários",
    title: "Monte o briefing uma vez, envie sempre",
    body: "Crie as perguntas e mande o link ou o QR code. A data de entrega é sempre obrigatória, e o cliente pode anexar imagens de referência.",
    photo: "formulario",
    art: <FormArt />,
  },
  {
    eyebrow: "Quadro",
    title: "Cada briefing vira um card",
    body: "As respostas chegam direto no quadro. Mova o card entre as etapas e todo mundo sabe em que pé está cada pedido.",
    tip: { touch: "Dica: toque e segure um card para arrastar", pointer: "Dica: arraste os cards entre as etapas" },
    photo: "quadro",
    art: <BoardArt />,
  },
  {
    eyebrow: "Clientes e equipe",
    title: "Quem pede sempre, quem sumiu",
    body: "Veja o histórico de cada cliente, chame pelo WhatsApp e convide a equipe com um link.",
    photo: "clientes",
    art: <PeopleArt />,
  },
];

const photoSrc = (name: string, w: 640 | 1280) => `/onboarding/${name}-${w}.webp`;

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const coarsePointer = () => window.matchMedia?.("(pointer: coarse)").matches;

/**
 * Apresentação antes do login (carrossel de 4 passos).
 * Celular: tela cheia no padrão Material 3 (indicador em segmentos, "Pular" no topo, botão principal embaixo, deslizar entre passos).
 * Desktop: tela dividida — texto e controles à esquerda, mini-tela do produto à direita.
 */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const title = useRef<HTMLHeadingElement>(null);
  const shownIndex = useRef(0);
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  const last = index === SLIDES.length - 1;
  const slide = SLIDES[index];

  const go = (next: number) => {
    if (next < 0 || next >= SLIDES.length) return;
    setDir(next > index ? 1 : -1);
    setIndex(next);
  };
  const advance = () => (last ? onDone() : go(index + 1));

  // Foco no título a cada passo: o leitor de tela anuncia o conteúdo novo
  useEffect(() => {
    if (shownIndex.current === index) return; // 1º passo (e remontagem do StrictMode): não força foco
    shownIndex.current = index;
    title.current?.focus({ preventScroll: true });
  }, [index]);

  // Pré-carrega a foto do próximo passo para a troca não piscar
  useEffect(() => {
    const next = SLIDES[index + 1];
    if (!next) return;
    const img = new Image();
    img.sizes = "(min-width: 744px) 55vw, 100vw";
    img.srcset = `${photoSrc(next.photo, 640)} 640w, ${photoSrc(next.photo, 1280)} 1280w`;
  }, [index]);

  useEffect(() => {
    document.title = "Bem-vindo · Papeloteca";
  }, []);

  function onKeyDown(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.key === "ArrowRight") { e.preventDefault(); advance(); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(index - 1); }
  }

  // Deslizar para os lados (toque ou mouse) troca o passo
  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }
  function onPointerUp(e: PointerEvent) {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0) advance();
    else go(index - 1);
  }

  const anim = reducedMotion() ? "" : dir === 1 ? s.enterNext : s.enterPrev;

  return (
    <main
      className={s.page}
      aria-roledescription="carrossel"
      aria-label="Apresentação da Papeloteca"
      onKeyDown={onKeyDown}
    >
      <div className={s.topBar}>
        <span className={s.brand}>Papeloteca</span>
        <ol className={s.progress} aria-hidden="true">
          {SLIDES.map((_, i) => (
            <li key={i} className={i <= index ? s.progressOn : undefined} />
          ))}
        </ol>
        {/* No último passo o "Pular" some, mas mantém o espaço (o progresso não pula de lugar) */}
        <button
          type="button"
          className={s.skip}
          onClick={onDone}
          data-placeholder={last || undefined}
          aria-hidden={last || undefined}
          tabIndex={last ? -1 : undefined}
        >
          Pular<span className="sr-only"> apresentação</span>
        </button>
      </div>

      <section
        key={index}
        className={`${s.slide} ${anim}`}
        role="group"
        aria-roledescription="slide"
        aria-label={`${index + 1} de ${SLIDES.length}`}
      >
        <div
          className={s.stage}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (drag.current = null)}
        >
          <img
            className={s.photo}
            src={photoSrc(slide.photo, 640)}
            srcSet={`${photoSrc(slide.photo, 640)} 640w, ${photoSrc(slide.photo, 1280)} 1280w`}
            sizes="(min-width: 744px) 55vw, 100vw"
            alt=""
            draggable={false}
            decoding="async"
          />
          {slide.art}
        </div>

        <div className={s.copy}>
          <p className={s.eyebrow}>
            <span className={s.count}>{index + 1} de {SLIDES.length}</span>
            {slide.eyebrow}
          </p>
          <h1 ref={title} tabIndex={-1} className={s.title}>{slide.title}</h1>
          <p className={s.body}>{slide.body}</p>
          {slide.tip && <p className={s.tip}>{coarsePointer() ? slide.tip.touch : slide.tip.pointer}</p>}

          <div className={s.actions}>
            {index > 0 && (
              <button type="button" className={s.back} onClick={() => go(index - 1)}>
                Voltar
              </button>
            )}
            <button type="button" className={s.next} onClick={advance}>
              {last ? "Entrar" : "Continuar"}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
