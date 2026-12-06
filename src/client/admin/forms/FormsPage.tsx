import { Link, useNavigate } from "react-router";
import { buttonClass, Fab } from "../../ui/Button";
import { Badge } from "../../ui/Chip";
import { Card } from "../../ui/Card";
import { EmptyState, ErrorState, Skeleton } from "../../ui/Feedback";
import { Icon } from "../../ui/Icon";
import { plural } from "../../lib/format";
import { PageHeader } from "../Shell";
import { useShareLink } from "../board/ShareSheet";
import { useForms } from "../queries";
import s from "./Forms.module.css";

export function FormsPage() {
  const forms = useForms();
  const share = useShareLink();
  const navigate = useNavigate();

  const newButton = <Link className={buttonClass()} to="/forms/new"><Icon name="plus" size={18} />Novo formulário</Link>;

  return (
    <>
      <PageHeader title="Formulários" text="Monte as perguntas e envie o link para o cliente." action={newButton} />
      {forms.isPending ? (
        <div className={s.grid}>{[0, 1, 2].map((i) => <Skeleton key={i} style={{ height: 260 }} />)}</div>
      ) : forms.isError ? (
        <ErrorState error={forms.error} onRetry={() => forms.refetch()} />
      ) : forms.data.length === 0 ? (
        <EmptyState icon="form" title="Nenhum formulário" text="Crie seu primeiro briefing." action={newButton} />
      ) : (
        <div className={s.grid}>
          {forms.data.map((f) => (
            <Card as="article" key={f.id} className={s.formCard}>
              <Link className={s.cover} to={`/forms/${f.id}`} aria-hidden="true" tabIndex={-1}><Icon name="form" size={40} /></Link>
              <div>
                <div className="row">
                  <h2 className={s.cardTitle}><Link to={`/forms/${f.id}`}>{f.title}</Link></h2>
                  <span className="spacer" />
                  <Badge tone={f.active ? "success" : "off"}>{f.active ? "Ativo" : "Inativo"}</Badge>
                </div>
                <p className="muted small">{plural(f.question_count, "pergunta", "perguntas")} · {plural(f.submission_count, "pedido", "pedidos")}</p>
                <p className={`muted xsmall ${s.slug}`}>/f/{f.slug}</p>
              </div>
              <div className={s.actions}>
                <Link className={buttonClass({ variant: "outline", size: "sm" })} to={`/forms/${f.id}`}><Icon name="edit" size={16} />Editar</Link>
                <button type="button" className={buttonClass({ variant: "ghost", size: "sm" })} onClick={() => share(f.title, f.slug)} disabled={!f.active}>
                  <Icon name="share" size={16} />Enviar link
                </button>
                <a className={buttonClass({ variant: "ghost", size: "sm" })} href={`/f/${f.slug}`} target="_blank" rel="noopener">
                  <Icon name="external" size={16} />Abrir
                </a>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Fab icon="plus" onClick={() => navigate("/forms/new")}>Novo formulário</Fab>
    </>
  );
}
