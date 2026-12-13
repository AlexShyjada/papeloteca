import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Answer, Column, UploadFile } from "../../../shared/types";
import { errorMessage } from "../../lib/api";
import { fmtDateTime, fmtIsoDate } from "../../lib/format";
import { Button, buttonClass } from "../../ui/Button";
import { Badge } from "../../ui/Chip";
import { useConfirm } from "../../ui/Confirm";
import { ErrorState, Skeleton } from "../../ui/Feedback";
import { Field, Select, Textarea } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useDeleteSubmission, usePatchSubmission, useSubmission } from "../queries";
import s from "./Board.module.css";

interface Props {
  id: string;
  columns: Column[];
  onClose: () => void;
  onMove: (id: string, columnId: string, index: number) => void;
}

export function SubmissionSheet({ id, columns, onClose, onMove }: Props) {
  const q = useSubmission(id);
  const del = useDeleteSubmission();
  const confirm = useConfirm();
  const toast = useToast();
  const data = q.data;

  async function remove(e: React.MouseEvent<HTMLButtonElement>) {
    const dialog = e.currentTarget.closest("dialog");
    if (!data) return;
    const ok = await confirm({
      title: "Excluir pedido?",
      message: `“${data.title}” e as imagens enviadas serão apagados permanentemente.`,
      confirmLabel: "Excluir pedido",
      danger: true,
    });
    if (!ok) return;
    del.mutate(id, {
      onSuccess: () => { dialog?.close(); toast("Pedido excluído"); },
      onError: (err) => toast(errorMessage(err), { type: "error" }),
    });
  }

  return (
    <Sheet
      title={data?.title ?? "Pedido"}
      onClose={onClose}
      footer={
        data && (
          <>
            <Button variant="link" danger icon="trash" onClick={remove} loading={del.isPending}>Excluir</Button>
            <a className={buttonClass({ variant: "dark" })} href={`mailto:${data.client_email}?subject=${encodeURIComponent(data.title)}`}>
              <Icon name="mail" size={18} />Responder
            </a>
          </>
        )
      }
    >
      {q.isPending ? (
        <Skeleton style={{ height: 280 }} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <Detail key={data!.id} data={data!} columns={columns} onMove={onMove} />
      )}
    </Sheet>
  );
}

function Detail({ data, columns, onMove }: { data: NonNullable<ReturnType<typeof useSubmission>["data"]>; columns: Column[]; onMove: Props["onMove"] }) {
  const patch = usePatchSubmission(data.id);
  const toast = useToast();
  const [title, setTitle] = useState(data.title);
  const [notes, setNotes] = useState(data.notes);
  const [status, setStatus] = useState("");
  const titleRef = useRef<HTMLTextAreaElement>(null);

  // Título cresce com o texto
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; }
  }, [title]);

  // Notas salvam sozinhas 700ms depois de parar de digitar
  useEffect(() => {
    if (notes === data.notes) return;
    setStatus("Salvando…");
    const t = setTimeout(() => {
      patch.mutate({ notes }, {
        onSuccess: () => setStatus("Salvo"),
        onError: (e) => { setStatus(""); toast(errorMessage(e), { type: "error" }); },
      });
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  function saveTitle() {
    const t = title.trim();
    if (!t) { setTitle(data.title); return; }
    if (t !== data.title) patch.mutate({ title: t }, { onError: (e) => toast(errorMessage(e), { type: "error" }) });
  }

  return (
    <>
      <section className={s.section}>
        <p className="muted small">{data.form_title} · enviado em {fmtDateTime(data.created_at)}</p>
        <label className="sr-only" htmlFor="d-title">Título do pedido</label>
        <textarea
          ref={titleRef}
          id="d-title"
          className={s.titleInput}
          rows={1}
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
        />
        <div className="row row-wrap" style={{ marginTop: 8 }}>
          <Badge large><Icon name="user" size={14} />{data.client_name}</Badge>
          <Badge large href={`mailto:${data.client_email}`}><Icon name="mail" size={14} />{data.client_email}</Badge>
        </div>
      </section>

      <QuoteDecision data={data} columns={columns} onMove={onMove} />

      <section className={s.section}>
        <Field label="Etapa">
          {(f) => (
            <Select id={f.id} value={data.column_id} onChange={(e) => onMove(data.id, e.target.value, 0)}>
              {columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          )}
        </Field>
      </section>

      <section className={s.section}>
        <h3 className={s.sectionTitle}>Briefing</h3>
        <dl className={s.kv}>
          {data.answers.map((a) => <AnswerItem key={a.question_id} answer={a} files={data.files} />)}
        </dl>
      </section>

      <section className={s.section}>
        <Field label={<span className="row">Notas internas <span className="spacer" /><span className={s.saved} aria-live="polite">{status}</span></span>} help="Visível só para a equipe.">
          {(f) => (
            <Textarea id={f.id} aria-describedby={f.describedBy} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Escopo combinado, valores, próximos passos…" />
          )}
        </Field>
      </section>
    </>
  );
}

const linkify = (text: string) =>
  text.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a> : part
  );

function AnswerItem({ answer: a, files }: { answer: Answer; files: UploadFile[] }) {
  const empty = a.value == null || a.value === "" || (Array.isArray(a.value) && !a.value.length);
  let value: React.ReactNode;
  if (empty) value = <dd className={s.noAnswer}>Sem resposta</dd>;
  else if (a.type === "images" && Array.isArray(a.value)) {
    const byId = new Map(files.map((f) => [f.id, f]));
    value = (
      <dd>
        <div className={s.gallery}>
          {a.value.filter((fid) => byId.has(fid)).map((fid) => (
            <a key={fid} href={`/files/${fid}`} target="_blank" rel="noopener" aria-label={`Abrir imagem ${byId.get(fid)!.filename} em nova aba`}>
              <img src={`/files/${fid}`} alt={byId.get(fid)!.filename || "Imagem de referência"} loading="lazy" />
            </a>
          ))}
        </div>
      </dd>
    );
  } else if (Array.isArray(a.value)) value = <dd className={s.tags}>{a.value.map((v) => <Badge key={v} large>{v}</Badge>)}</dd>;
  else if (a.type === "date") value = <dd>{fmtIsoDate(String(a.value))}</dd>;
  else if (a.type === "url") value = <dd><a href={String(a.value)} target="_blank" rel="noopener noreferrer">{String(a.value)}</a></dd>;
  else if (a.type === "email") value = <dd><a href={`mailto:${a.value}`}>{String(a.value)}</a></dd>;
  else value = <dd>{linkify(String(a.value))}</dd>;
  return <div><dt>{a.label}</dt>{value}</div>;
}

/** Na etapa "Orçamento em avaliação": o cliente aprovou → "Pedido aprovado"; reprovou → "Cancelados". */
function QuoteDecision({ data, columns, onMove }: { data: { id: string; column_id: string; title: string }; columns: Column[]; onMove: Props["onMove"] }) {
  const confirm = useConfirm();
  const current = columns.find((c) => c.id === data.column_id);
  if (current?.role !== "quote_review") return null;
  const approved = columns.find((c) => c.role === "approved");
  const canceled = columns.find((c) => c.role === "canceled");
  if (!approved && !canceled) return null;

  async function reject() {
    const ok = await confirm({
      title: "Orçamento reprovado?",
      message: `“${data.title}” vai para “${canceled!.name}”. Dá para desfazer logo em seguida.`,
      confirmLabel: "Mover para cancelados",
      danger: true,
    });
    if (ok) onMove(data.id, canceled!.id, 0);
  }

  return (
    <section className={`${s.section} ${s.decision}`} aria-labelledby="quote-q">
      <h3 id="quote-q" className={s.decisionTitle}>O cliente respondeu ao orçamento?</h3>
      <div className={s.decisionActions}>
        {canceled && <Button variant="outline" icon="thumbDown" onClick={reject}>Reprovou</Button>}
        {approved && <Button icon="thumbUp" onClick={() => onMove(data.id, approved.id, 0)}>Aprovou</Button>}
      </div>
    </section>
  );
}
