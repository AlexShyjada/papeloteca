import { useDeferredValue, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { SubmissionSummary } from "../../../shared/types";
import { errorMessage } from "../../lib/api";
import { Button, Fab } from "../../ui/Button";
import { chipClass, ChipSelect } from "../../ui/Chip";
import { EmptyState, ErrorState, Skeleton } from "../../ui/Feedback";
import { Icon } from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { currentIndex, useColumns, useForms, useMoveSubmission, useSubmissions } from "../queries";
import { Kanban } from "./Kanban";
import { ShareSheet } from "./ShareSheet";
import { SubmissionSheet } from "./SubmissionSheet";
import s from "./Board.module.css";

export function BoardPage() {
  const columns = useColumns();
  const submissions = useSubmissions();
  const forms = useForms();
  const move = useMoveSubmission();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [formId, setFormId] = useState("");
  const [sharing, setSharing] = useState(false);
  const deferredQuery = useDeferredValue(query);

  // O pedido aberto fica na URL (?pedido=…): o botão "voltar" do Android fecha o detalhe
  const openId = params.get("pedido");
  const open = (id: string) => setParams((p) => { p.set("pedido", id); return p; });
  const close = () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else setParams((p) => { p.delete("pedido"); return p; }, { replace: true });
  };

  const visible = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const out: Record<string, SubmissionSummary[]> = {};
    for (const sub of [...(submissions.data ?? [])].sort((a, b) => a.position - b.position)) {
      if (formId && sub.form_id !== formId) continue;
      if (q && !`${sub.title} ${sub.client_name} ${sub.client_email}`.toLowerCase().includes(q)) continue;
      (out[sub.column_id] ??= []).push(sub);
    }
    return out;
  }, [submissions.data, deferredQuery, formId]);

  function moveCard(id: string, columnId: string, index: number) {
    const list = submissions.data ?? [];
    const before = list.find((x) => x.id === id);
    if (!before) return;
    const undo = { column_id: before.column_id, index: currentIndex(list, id) };
    move.mutate(
      { id, column_id: columnId, index },
      {
        onSuccess: () => {
          if (before.column_id === columnId) return;
          const name = columns.data?.find((c) => c.id === columnId)?.name;
          toast(`Movido para “${name}”`, { action: { label: "Desfazer", onClick: () => move.mutate({ id, ...undo }) } });
        },
        onError: (e) => toast(errorMessage(e), { type: "error" }),
      }
    );
  }

  if (columns.isPending || submissions.isPending) {
    return (
      <div style={{ padding: "0 var(--gutter)" }}>
        <Skeleton style={{ height: 56, borderRadius: 999, maxWidth: 480 }} />
        <div className="row" style={{ marginTop: 24, gap: 12, alignItems: "flex-start" }}>
          {[0, 1, 2].map((i) => <Skeleton key={i} style={{ flex: "0 0 min(86vw, 300px)", height: 320 }} />)}
        </div>
      </div>
    );
  }
  if (columns.isError || submissions.isError) {
    return <ErrorState error={columns.error ?? submissions.error} onRetry={() => { columns.refetch(); submissions.refetch(); }} />;
  }

  return (
    <div className={s.page}>
      <div className={s.head}>
        <h1>Quadro</h1>
        <span className={s.headCount}>{submissions.data.length} {submissions.data.length === 1 ? "pedido" : "pedidos"}</span>
        <span className="spacer" />
        <Button className={s.headAction} size="sm" icon="share" onClick={() => setSharing(true)}>Enviar formulário</Button>
      </div>
      <div className={s.toolbar}>
        <form className={s.search} role="search" onSubmit={(e) => e.preventDefault()}>
          <Icon name="search" />
          <label className="sr-only" htmlFor="q">Buscar pedidos</label>
          <input id="q" type="search" placeholder="Buscar por pedido ou cliente" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" enterKeyHint="search" />
          <span className={s.searchGo} aria-hidden="true"><Icon name="search" size={16} /></span>
        </form>
        <div className={s.filters}>
          <label className="sr-only" htmlFor="form-filter">Filtrar por formulário</label>
          <ChipSelect id="form-filter" value={formId} onChange={(e) => setFormId(e.target.value)} aria-pressed={!!formId}>
            <option value="">Todos os formulários</option>
            {forms.data?.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
          </ChipSelect>
          <Link to="/columns" className={`${chipClass} ${s.manageLink}`}><Icon name="columns" size={16} />Gerenciar etapas</Link>
        </div>
      </div>

      {columns.data.length === 0 ? (
        <EmptyState icon="columns" title="Nenhuma etapa" text="Crie as etapas do seu fluxo para começar." action={<Link className={chipClass} to="/columns">Criar etapas</Link>} />
      ) : (
        <Kanban
          columns={columns.data}
          submissions={submissions.data}
          visible={visible}
          filtering={!!(deferredQuery.trim() || formId)}
          onOpen={open}
          onMove={moveCard}
        />
      )}

      <Fab icon="share" onClick={() => setSharing(true)}>Enviar formulário</Fab>
      {sharing && <ShareSheet onClose={() => setSharing(false)} />}
      {openId && <SubmissionSheet id={openId} columns={columns.data} onClose={close} onMove={moveCard} />}
    </div>
  );
}
