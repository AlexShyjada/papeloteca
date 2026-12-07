import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import QRCode from "qrcode";
import { Button, IconButton } from "../../ui/Button";
import { Skeleton } from "../../ui/Feedback";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useForms } from "../queries";
import s from "./Board.module.css";

export const publicUrl = (slug: string) => `${location.origin}/f/${slug}`;

type Target = { title: string; slug: string };

/**
 * Abre a folha de envio de um formulário (QR code, copiar link e menu do sistema).
 * Devolve a função que abre e o elemento a renderizar.
 */
export function useShareLink(): [(title: string, slug: string) => void, ReactNode] {
  const [target, setTarget] = useState<Target | null>(null);
  const node = target && (
    <Sheet variant="sheet" title="Enviar formulário" onClose={() => setTarget(null)}>
      <FormLinkPanel {...target} />
    </Sheet>
  );
  return [(title, slug) => setTarget({ title, slug }), node];
}

/** Painel de envio: QR code para o cliente escanear, link para copiar e menu de compartilhar do sistema. */
function FormLinkPanel({ title, slug }: Target) {
  const toast = useToast();
  const url = publicUrl(slug);
  const [svg, setSvg] = useState("");
  const canShare = typeof navigator.share === "function";

  useEffect(() => {
    let alive = true;
    QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#222222", light: "#ffffff" } })
      .then((x) => alive && setSvg(x));
    return () => { alive = false; };
  }, [url]);

  async function copy() {
    try { await navigator.clipboard.writeText(url); toast("Link copiado"); }
    catch { window.prompt("Copie o link:", url); }
  }

  // Só a URL: ao escolher "Copiar" no menu do sistema, vai apenas o link
  async function shareSystem() {
    try { await navigator.share({ url }); }
    catch (e) { if ((e as Error).name !== "AbortError") copy(); }
  }

  async function downloadQr() {
    const png = await QRCode.toDataURL(url, { width: 1024, margin: 2, errorCorrectionLevel: "M", color: { dark: "#222222", light: "#ffffff" } });
    const a = document.createElement("a");
    a.href = png;
    a.download = `qrcode-${slug}.png`;
    a.click();
  }

  return (
    <div className={s.sharePanel}>
      <p className={s.shareTitle}>{title}</p>
      <figure className={s.qr}>
        {svg ? <span className={s.qrSvg} role="img" aria-label={`QR code do link ${url}`} dangerouslySetInnerHTML={{ __html: svg }} /> : <Skeleton style={{ width: "100%", height: "100%" }} />}
        <figcaption>Aponte a câmera do celular para abrir o formulário</figcaption>
      </figure>
      <div className={s.urlBox}>
        <span className={s.urlText}>{url.replace(/^https?:\/\//, "")}</span>
        <IconButton icon="copy" label="Copiar link" onClick={copy} />
      </div>
      <div className={s.shareActions}>
        {canShare && <Button variant="dark" icon="share" block onClick={shareSystem}>Compartilhar…</Button>}
        {!canShare && <Button variant="dark" icon="copy" block onClick={copy}>Copiar link</Button>}
        <Button variant="link" icon="download" onClick={downloadQr}>Baixar QR code</Button>
      </div>
    </div>
  );
}

export function ShareSheet({ onClose }: { onClose: () => void }) {
  const forms = useForms();
  const active = forms.data?.filter((f) => f.active) ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = active.length === 1 ? active[0] : active.find((f) => f.id === picked);

  return (
    <Sheet variant="sheet" title="Enviar formulário" onClose={onClose}>
      {forms.isPending ? (
        <Skeleton style={{ height: 320 }} />
      ) : active.length === 0 ? (
        <p className="muted">Nenhum formulário ativo. <Link to="/forms">Criar ou ativar um formulário</Link>.</p>
      ) : chosen ? (
        <>
          {active.length > 1 && (
            <button type="button" className={s.shareBack} onClick={() => setPicked(null)}><Icon name="left" size={18} />Outros formulários</button>
          )}
          <FormLinkPanel title={chosen.title} slug={chosen.slug} />
        </>
      ) : (
        <ul className={s.shareList}>
          {active.map((f) => (
            <li key={f.id}>
              <button type="button" className={s.shareItem} onClick={() => setPicked(f.id)}>
                <div>
                  <strong>{f.title}</strong>
                  <p className="muted xsmall">/f/{f.slug}</p>
                </div>
                <Icon name="right" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
