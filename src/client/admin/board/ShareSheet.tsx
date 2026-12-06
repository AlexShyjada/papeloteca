import { Link } from "react-router";
import { Button } from "../../ui/Button";
import { Skeleton } from "../../ui/Feedback";
import { Sheet } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useForms } from "../queries";
import s from "./Board.module.css";

export const publicUrl = (slug: string) => `${location.origin}/f/${slug}`;

/** Compartilha o link: menu nativo de compartilhamento (Android/iOS) ou copia. */
export function useShareLink() {
  const toast = useToast();
  return async (title: string, slug: string) => {
    const url = publicUrl(slug);
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try { await navigator.share({ title, text: `Preencha o briefing: ${title}`, url }); return; }
      catch (e) { if ((e as Error).name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); toast("Link copiado"); }
    catch { window.prompt("Copie o link:", url); }
  };
}

export function ShareSheet({ onClose }: { onClose: () => void }) {
  const forms = useForms();
  const share = useShareLink();
  const active = forms.data?.filter((f) => f.active) ?? [];
  return (
    <Sheet variant="sheet" title="Enviar formulário ao cliente" onClose={onClose}>
      {forms.isPending ? (
        <Skeleton style={{ height: 120 }} />
      ) : active.length === 0 ? (
        <p className="muted">Nenhum formulário ativo. <Link to="/forms">Criar ou ativar um formulário</Link>.</p>
      ) : (
        <ul className={s.shareList}>
          {active.map((f) => (
            <li key={f.id} className={s.shareItem}>
              <div>
                <strong>{f.title}</strong>
                <p className="muted xsmall">/f/{f.slug}</p>
              </div>
              <Button variant="outline" size="sm" icon="share" onClick={() => share(f.title, f.slug)}>Enviar</Button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
