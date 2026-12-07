import { type ReactNode, useEffect, useId, useRef } from "react";
import { IconButton } from "./Button";
import s from "./Sheet.module.css";

export type SheetVariant = "fullscreen" | "sheet" | "dialog";

interface SheetProps {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Ação principal no top app bar do diálogo em tela cheia (padrão M3). Some no desktop. */
  headerAction?: ReactNode;
  variant?: SheetVariant;
  /** Role "alertdialog" para confirmações. */
  alert?: boolean;
}

/**
 * Modal acessível sobre <dialog> nativo (foco preso, Esc fecha, foco volta ao gatilho).
 * O componente pai controla a montagem: renderize quando aberto e desmonte em onClose.
 */
export function Sheet({ title, onClose, children, footer, headerAction, variant = "fullscreen", alert }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    // ignora eventos "close" atrasados (ex.: remontagem do StrictMode reabre o diálogo antes do evento disparar)
    const handleClose = () => { if (!dialog.open) onCloseRef.current(); };
    dialog.addEventListener("close", handleClose);

    // Fechar com animação, venha de onde vier (scrim, X, Esc, "Cancelar" que chama dialog.close()):
    // o bottom sheet e a tela cheia descem; no desktop e no diálogo básico, some com fade.
    const nativeClose = HTMLDialogElement.prototype.close.bind(dialog);
    let closing = false;
    const animatedClose = () => {
      if (closing || !dialog.open) return;
      closing = true;
      dialog.classList.add(s.closing);
      const slide = variant !== "dialog" && !matchMedia("(min-width: 744px)").matches;
      const from = getComputedStyle(dialog).transform;
      const start = from === "none" ? "translateY(0)" : from;
      const anim = matchMedia("(prefers-reduced-motion: reduce)").matches
        ? null
        : dialog.animate(
            slide
              ? [{ transform: start }, { transform: "translateY(100%)" }]
              : [{ opacity: 1, transform: start }, { opacity: 0, transform: "translateY(16px) scale(0.98)" }],
            { duration: slide ? 250 : 180, easing: "cubic-bezier(0.3, 0, 0.8, 0.15)", fill: "forwards" }
          );
      let done = false;
      const finish = () => { if (!done) { done = true; nativeClose(); } };
      (anim ? anim.finished : Promise.resolve()).catch(() => {}).finally(finish);
      setTimeout(finish, 400); // garantia: aba em segundo plano pausa animações
    };
    dialog.close = animatedClose;
    const onCancel = (e: Event) => { e.preventDefault(); animatedClose(); }; // Esc
    dialog.addEventListener("cancel", onCancel);

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", onCancel);
      document.body.style.overflow = "";
      if (dialog.open) nativeClose();
      if (opener?.isConnected) opener.focus();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => ref.current?.close();

  // Arrastar a alça para baixo fecha o bottom sheet (gesto M3)
  const drag = useRef<{ y: number; dy: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { y: e.clientY, dy: 0 };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || !ref.current) return;
    drag.current.dy = Math.max(0, e.clientY - drag.current.y);
    ref.current.style.transform = `translateY(${drag.current.dy}px)`;
  };
  const onPointerUp = () => {
    if (!drag.current || !ref.current) return;
    const dismiss = drag.current.dy > 96;
    drag.current = null;
    if (dismiss) return close(); // desce a partir de onde o dedo soltou
    ref.current.style.transition = "transform 200ms";
    ref.current.style.transform = "";
    setTimeout(() => ref.current && (ref.current.style.transition = ""), 200);
  };

  const cls = [s.dialog, variant === "fullscreen" ? s.fullscreen : variant === "sheet" ? s.sheet : s.basic].join(" ");

  return (
    <dialog
      ref={ref}
      className={cls}
      aria-labelledby={titleId}
      role={alert ? "alertdialog" : undefined}
      onClick={(e) => { if (e.target === ref.current) close(); }} // toque no scrim fecha
    >
      {variant === "sheet" && (
        <div className={s.handleArea} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <span className={s.handle} />
        </div>
      )}
      <header className={s.head}>
        <IconButton className={s.close} icon="close" label="Fechar" onClick={close} />
        <h2 className={s.title} id={titleId}>{title}</h2>
        {headerAction && <div className={s.headAction}>{headerAction}</div>}
      </header>
      <div className={s.body}>{children}</div>
      {footer && <footer className={s.foot}>{footer}</footer>}
    </dialog>
  );
}

/** Fecha o <dialog> ancestral (para botões "Cancelar" dentro do rodapé). */
export function closeNearestDialog(el: Element | null) {
  el?.closest("dialog")?.close();
}
