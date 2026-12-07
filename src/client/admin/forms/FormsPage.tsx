import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { buttonClass, Fab, IconButton } from "../../ui/Button";
import { Badge } from "../../ui/Chip";
import { EmptyState, ErrorState, Skeleton } from "../../ui/Feedback";
import { Icon } from "../../ui/Icon";
import { plural, relTime } from "../../lib/format";
import { PageHeader } from "../Shell";
import { useShareLink } from "../board/ShareSheet";
import { useForms } from "../queries";
import s from "./Forms.module.css";

/** Lista de formulários (padrão Typeform/Tally): uma linha por formulário, clique abre o editor. */
export function FormsPage() {
  const forms = useForms();
  const share = useShareLink();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...(forms.data ?? [])]
      .filter((f) => !q || `${f.title} ${f.slug}`.toLowerCase().includes(q))
      .sort((a, b) => Number(b.active) - Number(a.active) || b.updated_at - a.updated_at);
  }, [forms.data, query]);

  const newButton = <Link className={buttonClass({ size: "sm" })} to="/forms/new"><Icon name="plus" size={18} />Novo formulário</Link>;

  return (
    <div className={s.listPage}>
      <PageHeader title="Formulários" text="Briefings que o cliente preenche pelo link. Cada envio vira um pedido no quadro." action={newButton} />
      {forms.isPending ? (
        <Skeleton style={{ height: 240 }} />
      ) : forms.isError ? (
        <ErrorState error={forms.error} onRetry={() => forms.refetch()} />
      ) : forms.data.length === 0 ? (
        <EmptyState icon="form" title="Nenhum formulário" text="Crie o primeiro briefing para enviar aos clientes." action={newButton} />
      ) : (
        <>
          {forms.data.length > 4 && (
            <div className={s.listTools}>
              <label className={s.search}>
                <Icon name="search" size={18} />
                <span className="sr-only">Buscar formulários</span>
                <input type="search" placeholder="Buscar formulário" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
            </div>
          )}
          <div className={s.table} role="list">
            <div className={s.tableHead} aria-hidden="true">
              <span>Nome</span><span>Status</span><span>Perguntas</span><span>Pedidos</span><span>Editado</span><span />
            </div>
            {list.map((f) => (
              <div key={f.id} className={s.row} role="listitem">
                <Link to={`/forms/${f.id}`} className={s.rowMain}>
                  <span className={s.rowIcon} aria-hidden="true"><Icon name="form" size={18} /></span>
                  <span className={s.rowText}>
                    <strong>{f.title}</strong>
                    <span className={s.rowSub}>
                      <span className={s.mobileOnly}>{f.active ? "Ativo" : "Inativo"} · {plural(f.question_count, "pergunta", "perguntas")} · {plural(f.submission_count, "pedido", "pedidos")}</span>
                      <span className={s.desktopOnly}>/f/{f.slug}</span>
                    </span>
                  </span>
                </Link>
                <span className={s.cell}><Badge tone={f.active ? "success" : "off"}>{f.active ? "Ativo" : "Inativo"}</Badge></span>
                <span className={s.cellNum}>{f.question_count}</span>
                <span className={s.cellNum}>{f.submission_count}</span>
                <span className={s.cellMuted}>{relTime(f.updated_at)}</span>
                <span className={s.rowActions}>
                  <IconButton icon="share" label={`Enviar link de ${f.title}`} disabled={!f.active} onClick={() => share(f.title, f.slug)} />
                  <a className={`${s.iconLink} ${s.desktopOnlyFlex}`} href={`/f/${f.slug}`} target="_blank" rel="noopener" aria-label={`Abrir ${f.title} como o cliente vê`} title="Abrir como o cliente vê">
                    <Icon name="external" size={20} />
                  </a>
                </span>
              </div>
            ))}
            {list.length === 0 && <p className={s.noResults}>Nenhum formulário encontrado.</p>}
          </div>
        </>
      )}
      <Fab icon="plus" onClick={() => navigate("/forms/new")}>Novo formulário</Fab>
    </div>
  );
}
