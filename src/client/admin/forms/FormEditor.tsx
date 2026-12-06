import { useEffect, useRef, useState } from "react";
import { useBlocker, useNavigate } from "react-router";
import type { FormInput } from "../../../shared/types";
import { errorMessage } from "../../lib/api";
import { plural } from "../../lib/format";
import { Button, buttonClass } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { useConfirm } from "../../ui/Confirm";
import { ErrorState, Skeleton } from "../../ui/Feedback";
import { Field, Input, Switch, Textarea } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { PageHeader } from "../Shell";
import { useDeleteForm, useForm, useSaveForm } from "../queries";
import { blankQuestion, type QuestionAction, QuestionEditor } from "./QuestionEditor";
import s from "./Forms.module.css";

const EMPTY: FormInput = {
  title: "",
  description: "",
  success_message: "Recebemos seu briefing! Entraremos em contato em breve.",
  active: true,
  questions: [blankQuestion("long_text")],
};

export function FormEditor({ id }: { id?: string }) {
  const form = useForm(id);
  if (id && form.isPending) return <div className={s.editor}><Skeleton style={{ height: 360 }} /></div>;
  if (id && form.isError) return <ErrorState error={form.error} onRetry={() => form.refetch()} />;
  const initial: FormInput = form.data
    ? { title: form.data.title, description: form.data.description, success_message: form.data.success_message, active: form.data.active, slug: form.data.slug, questions: form.data.questions }
    : EMPTY;
  return <Editor id={id} initial={initial} />;
}

function Editor({ id, initial }: { id?: string; initial: FormInput }) {
  const [draft, setDraft] = useState<FormInput>(initial);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; questions?: Record<string, string> }>({});
  const [focusTarget, setFocusTarget] = useState<{ id: string; act?: QuestionAction } | null>(null);
  const save = useSaveForm(id);
  const del = useDeleteForm();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const titleRef = useRef<HTMLInputElement>(null);

  const update = (patch: Partial<FormInput>) => { setDraft((d) => ({ ...d, ...patch })); setDirty(true); };

  // Sair com alterações não salvas (link, "voltar", fechar a aba) pede confirmação
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    confirm({ title: "Descartar alterações?", message: "As alterações neste formulário não foram salvas.", confirmLabel: "Descartar", danger: true })
      .then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker, confirm]);
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", onUnload);
    return () => removeEventListener("beforeunload", onUnload);
  }, [dirty]);

  // Mover/duplicar/excluir reordena o DOM e tira o foco: devolvemos o foco ao lugar certo
  useEffect(() => {
    if (!focusTarget) return;
    const card = document.querySelector(`[data-qid="${focusTarget.id}"]`);
    const el = card?.querySelector<HTMLElement>(`[data-act="${focusTarget.act}"]:not(:disabled)`) ?? card?.querySelector<HTMLElement>("[data-label]");
    el?.focus();
    setFocusTarget(null);
  }, [focusTarget]);

  function onAction(index: number, act: QuestionAction) {
    const qs = [...draft.questions];
    const q = qs[index];
    if (act === "up") [qs[index - 1], qs[index]] = [qs[index], qs[index - 1]];
    if (act === "down") [qs[index + 1], qs[index]] = [qs[index], qs[index + 1]];
    if (act === "duplicate") qs.splice(index + 1, 0, { ...structuredClone(q), id: crypto.randomUUID() });
    if (act === "delete") qs.splice(index, 1);
    update({ questions: qs });
    if (act === "duplicate") setFocusTarget({ id: qs[index + 1].id });
    else if (act === "delete") qs.length && setFocusTarget({ id: qs[Math.min(index, qs.length - 1)].id });
    else setFocusTarget({ id: q.id, act });
  }

  function addQuestion() {
    const q = blankQuestion();
    update({ questions: [...draft.questions, q] });
    setFocusTarget({ id: q.id });
  }

  function validate() {
    const e: typeof errors = {};
    if (!draft.title.trim()) e.title = "Dê um título ao formulário.";
    const qErr: Record<string, string> = {};
    draft.questions.forEach((q) => { if (!q.label.trim()) qErr[q.id] = "Escreva a pergunta."; });
    if (Object.keys(qErr).length) e.questions = qErr;
    setErrors(e);
    if (e.title) titleRef.current?.focus();
    else if (e.questions) setFocusTarget({ id: Object.keys(qErr)[0] });
    return !e.title && !e.questions;
  }

  function submit() {
    if (!validate()) return toast("Revise os campos destacados.", { type: "error" });
    save.mutate(draft, {
      onSuccess: (saved) => {
        setDirty(false);
        toast("Formulário salvo");
        if (!id) setTimeout(() => navigate(`/forms/${saved.id}`, { replace: true }));
        else setDraft((d) => ({ ...d, slug: saved.slug }));
      },
      onError: (e) => toast(errorMessage(e), { type: "error" }),
    });
  }

  async function remove() {
    const ok = await confirm({
      title: "Excluir formulário?",
      message: "O link público deixará de funcionar. Formulários com pedidos não podem ser excluídos — desative-os.",
      confirmLabel: "Excluir formulário",
      danger: true,
    });
    if (!ok || !id) return;
    del.mutate(id, {
      onSuccess: () => { setDirty(false); toast("Formulário excluído"); setTimeout(() => navigate("/forms")); },
      onError: (e) => toast(errorMessage(e), { type: "error" }),
    });
  }

  return (
    <div className={s.editor}>
      <PageHeader title={id ? "Editar formulário" : "Novo formulário"} />
      <Card className="stack">
        <Field label="Título" required error={errors.title}>
          {(f) => (
            <Input ref={titleRef} id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid || undefined} maxLength={200}
              value={draft.title} placeholder="Ex.: Briefing de identidade visual" onChange={(e) => update({ title: e.target.value })} />
          )}
        </Field>
        <Field label="Descrição" optional>
          {(f) => <Textarea id={f.id} maxLength={2000} value={draft.description} placeholder="Explique ao cliente o que esperar." onChange={(e) => update({ description: e.target.value })} />}
        </Field>
        <Field label="Mensagem após o envio">
          {(f) => <Input id={f.id} maxLength={1000} value={draft.success_message} onChange={(e) => update({ success_message: e.target.value })} />}
        </Field>
        {id && (
          <Field label="Link público" help="Só letras minúsculas, números e hífens.">
            {(f) => (
              <div className="row">
                <span className="muted small">/f/</span>
                <Input id={f.id} aria-describedby={f.describedBy} compact maxLength={40} value={draft.slug ?? ""}
                  onChange={(e) => update({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} />
              </div>
            )}
          </Field>
        )}
        <Switch label="Aceitando respostas" checked={draft.active} onChange={(e) => update({ active: e.target.checked })} />
      </Card>

      <div className={s.sectionHead}>
        <h2>Perguntas</h2>
        <span className="spacer" />
        <span className="muted small">{plural(draft.questions.length, "pergunta", "perguntas")}</span>
      </div>
      <p className={s.note}>Nome, e-mail e nome do pedido são pedidos automaticamente no início do formulário.</p>

      <ol className={s.questions}>
        {draft.questions.map((q, i) => (
          <QuestionEditor
            key={q.id}
            question={q}
            index={i}
            total={draft.questions.length}
            error={errors.questions?.[q.id]}
            onChange={(nq) => update({ questions: draft.questions.map((x) => (x.id === q.id ? nq : x)) })}
            onAction={(a) => onAction(i, a)}
          />
        ))}
      </ol>
      <Button variant="outline" block icon="plus" className={s.addBtn} onClick={addQuestion}>Adicionar pergunta</Button>

      {id && <Button variant="link" danger icon="trash" className={s.danger} onClick={remove}>Excluir formulário</Button>}

      <div className={s.bar}>
        {id && initial.slug && (
          <a className={buttonClass({ variant: "ghost", size: "sm" })} href={`/f/${initial.slug}`} target="_blank" rel="noopener">
            <Icon name="external" size={16} />Ver
          </a>
        )}
        <span className="spacer" />
        {dirty && <span className={s.dirty}>Alterações não salvas</span>}
        <Button onClick={submit} loading={save.isPending}>Salvar</Button>
      </div>
    </div>
  );
}
