import { useEffect, useState } from "react";
import { Link, useBlocker, useNavigate } from "react-router";
import { closestCenter, DndContext, type DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { FormInput, Question } from "../../../shared/types";
import { errorMessage } from "../../lib/api";
import { Button, buttonClass } from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { ErrorState, Skeleton } from "../../ui/Feedback";
import { Field, Input, Switch, Textarea } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useShareLink } from "../board/ShareSheet";
import { useDeleteForm, useForm, useSaveForm } from "../queries";
import { QuestionEditor, QuestionPreview } from "./QuestionEditor";
import { blankQuestion, withType } from "./questionTypes";
import { TypeSelect } from "./TypeSelect";
import { ImagePicker } from "./ImagePicker";
import { COVER_IMAGES, coverSrc, DEFAULT_COVER, DEFAULT_END, END_IMAGES, endSrc } from "../../../shared/imageLibrary";
import s from "./Forms.module.css";

const EMPTY: FormInput = {
  title: "",
  description: "",
  success_message: "Recebemos seu briefing! Entraremos em contato em breve.",
  active: true,
  cover_image: DEFAULT_COVER,
  end_image: DEFAULT_END,
  questions: [{ ...blankQuestion("long_text"), label: "Qual é o objetivo do projeto?", required: true }],
};

/** Itens fixos do roteiro, além das perguntas. */
type Fixed = "start" | "client" | "end";
type Selection = Fixed | string;

const useIsWide = () => {
  const q = "(min-width: 950px)";
  const [wide, setWide] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
};

export function FormEditor({ id }: { id?: string }) {
  const form = useForm(id);
  if (id && form.isPending) return <div className={s.editorPage}><Skeleton style={{ height: 360, margin: 24 }} /></div>;
  if (id && form.isError) return <ErrorState error={form.error} onRetry={() => form.refetch()} />;
  const initial: FormInput = form.data
    ? { title: form.data.title, description: form.data.description, success_message: form.data.success_message, active: form.data.active, slug: form.data.slug, cover_image: form.data.cover_image, end_image: form.data.end_image, questions: form.data.questions }
    : EMPTY;
  return <Editor id={id} initial={initial} />;
}

function Editor({ id, initial }: { id?: string; initial: FormInput }) {
  const [draft, setDraft] = useState<FormInput>(initial);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<"content" | "settings">("content");
  const [selected, setSelected] = useState<Selection>(id ? initial.questions[0]?.id ?? "start" : "start");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; questions?: Record<string, string> }>({});
  const wide = useIsWide();
  const save = useSaveForm(id);
  const del = useDeleteForm();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [share, shareSheet] = useShareLink();

  const update = (patch: Partial<FormInput>) => { setDraft((d) => ({ ...d, ...patch })); setDirty(true); };
  const setQuestion = (q: Question) => update({ questions: draft.questions.map((x) => (x.id === q.id ? q : x)) });

  // Sair com alterações não salvas pede confirmação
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

  function select(item: Selection) {
    setSelected(item);
    if (!wide) setMobileOpen(true);
    else requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-stage] input, [data-stage] textarea")?.focus());
  }

  function addQuestion() {
    const q = blankQuestion("short_text");
    update({ questions: [...draft.questions, q] });
    select(q.id);
  }

  function duplicate(q: Question) {
    const i = draft.questions.findIndex((x) => x.id === q.id);
    const copy = { ...structuredClone(q), id: crypto.randomUUID() };
    update({ questions: [...draft.questions.slice(0, i + 1), copy, ...draft.questions.slice(i + 1)] });
    setSelected(copy.id);
    toast("Pergunta duplicada");
  }

  function removeQuestion(q: Question) {
    const before = draft.questions;
    const i = before.findIndex((x) => x.id === q.id);
    const next = before.filter((x) => x.id !== q.id);
    update({ questions: next });
    setSelected(next[Math.min(i, next.length - 1)]?.id ?? "start");
    setMobileOpen(false);
    toast("Pergunta excluída", { action: { label: "Desfazer", onClick: () => { setDraft((d) => ({ ...d, questions: before })); setSelected(q.id); } } });
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = draft.questions.findIndex((q) => q.id === active.id);
    const to = draft.questions.findIndex((q) => q.id === over.id);
    update({ questions: arrayMove(draft.questions, from, to) });
  }

  function validate() {
    const e: typeof errors = {};
    if (!draft.title.trim()) e.title = "Dê um título ao formulário.";
    const qErr: Record<string, string> = {};
    draft.questions.forEach((q) => { if (!q.label.trim()) qErr[q.id] = "Escreva a pergunta."; });
    if (Object.keys(qErr).length) e.questions = qErr;
    setErrors(e);
    if (e.title) { setTab("content"); select("start"); }
    else if (e.questions) { setTab("content"); select(Object.keys(qErr)[0]); }
    return !e.title && !e.questions;
  }

  function submit() {
    if (!draft.questions.length) return toast("Adicione pelo menos uma pergunta.", { type: "error" });
    if (!validate()) return toast("Revise os itens marcados.", { type: "error" });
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
      message: "O link público deixa de funcionar. Formulários que já têm pedidos não podem ser excluídos — desative-os.",
      confirmLabel: "Excluir formulário",
      danger: true,
    });
    if (!ok || !id) return;
    del.mutate(id, {
      onSuccess: () => { setDirty(false); toast("Formulário excluído"); setTimeout(() => navigate("/forms")); },
      onError: (e) => toast(errorMessage(e), { type: "error" }),
    });
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const qIndex = draft.questions.findIndex((q) => q.id === selected);
  const current = qIndex >= 0 ? draft.questions[qIndex] : null;

  const stage = current ? (
    <QuestionEditor question={current} number={qIndex + 1} error={errors.questions?.[current.id]}
      onChange={(q) => { setQuestion(q); if (errors.questions?.[q.id] && q.label.trim()) setErrors((x) => ({ ...x, questions: { ...x.questions, [q.id]: "" } })); }}
      onDuplicate={() => duplicate(current)} onDelete={() => removeQuestion(current)} />
  ) : selected === "start" ? (
    <div className={s.panel}>
      <header className={s.panelHead}><span className={s.panelEyebrow}>Início do formulário</span></header>
      <div className="stack">
        <Field label="Título" required error={errors.title} help="É o que o cliente vê no topo da página.">
          {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid || undefined} maxLength={200} value={draft.title}
            placeholder="Ex.: Briefing de identidade visual" onChange={(e) => { update({ title: e.target.value }); setErrors((x) => ({ ...x, title: undefined })); }} />}
        </Field>
        <Field label="Descrição" optional help="Explique ao cliente o que esperar e quanto tempo leva.">
          {(f) => <Textarea id={f.id} aria-describedby={f.describedBy} rows={5} maxLength={2000} value={draft.description}
            placeholder="Ex.: Conte sobre o seu projeto. Leva uns 5 minutos." onChange={(e) => update({ description: e.target.value })} />}
        </Field>
        <ImagePicker label="Imagem de capa" help="Aparece na abertura do formulário." name="cover" wide
          options={COVER_IMAGES} value={draft.cover_image ?? DEFAULT_COVER} src={coverSrc} onChange={(id) => update({ cover_image: id })} />
      </div>
    </div>
  ) : selected === "client" ? (
    <div className={s.panel}>
      <header className={s.panelHead}><span className={s.panelEyebrow}>Dados do cliente</span></header>
      <p className={s.infoBox}><Icon name="alert" size={18} />Estes campos são fixos e aparecem sempre no início: com eles o pedido chega ao quadro já identificado.</p>
      <ul className={s.fixedList}>
        <li><Icon name="user" size={18} />Nome <span className="muted small">obrigatório</span></li>
        <li><Icon name="mail" size={18} />E-mail <span className="muted small">obrigatório</span></li>
        <li><Icon name="text" size={18} />Nome do pedido ou projeto <span className="muted small">obrigatório · vira o título do cartão</span></li>
      </ul>
    </div>
  ) : (
    <div className={s.panel}>
      <header className={s.panelHead}><span className={s.panelEyebrow}>Mensagem final</span></header>
      <Field label="Mensagem após o envio" help="Aparece quando o cliente termina. Diga o que acontece em seguida.">
        {(f) => <Textarea id={f.id} aria-describedby={f.describedBy} rows={4} maxLength={1000} value={draft.success_message}
          onChange={(e) => update({ success_message: e.target.value })} />}
      </Field>
      <ImagePicker label="Imagem final" help="Aparece junto da mensagem, com o confete." name="end"
        options={END_IMAGES} value={draft.end_image ?? DEFAULT_END} src={endSrc} onChange={(id) => update({ end_image: id })} />
    </div>
  );

  const preview = current ? <QuestionPreview question={current} number={qIndex + 1} /> : selected === "start" ? (
    <div className={s.preview} aria-hidden="true">
      <img className={s.previewCover} src={coverSrc(draft.cover_image ?? DEFAULT_COVER)} alt="" />
      <p className={s.previewTitle}>{draft.title || <span className={s.placeholderText}>Título do formulário</span>}</p>
      <p className={s.previewHelp} style={{ whiteSpace: "pre-wrap" }}>{draft.description || "Descrição do formulário"}</p>
    </div>
  ) : selected === "client" ? (
    <div className={s.preview} aria-hidden="true">
      {["Nome *", "E-mail *", "Nome do pedido ou projeto *"].map((l) => <div key={l} className={s.mockField}><span>{l}</span><div className={s.mock} /></div>)}
    </div>
  ) : (
    <div className={`${s.preview} ${s.previewDone}`} aria-hidden="true">
      <img className={s.previewEnd} src={endSrc(draft.end_image ?? DEFAULT_END)} alt="" />
      <p className={s.previewTitle}>Briefing enviado!</p>
      <p className={s.previewHelp}>{draft.success_message}</p>
    </div>
  );

  return (
    <div className={s.editorPage}>
      <header className={s.editorBar}>
        <nav className={s.crumbs} aria-label="Caminho">
          <Link to="/forms">Formulários</Link>
          <Icon name="left" size={14} className={s.crumbSep} />
          <span className={s.crumbTitle}>{draft.title || "Novo formulário"}</span>
        </nav>
        <div className={s.tabs} role="tablist" aria-label="Seções do editor">
          <button type="button" role="tab" aria-selected={tab === "content"} onClick={() => setTab("content")}><Icon name="form" size={16} />Perguntas</button>
          <button type="button" role="tab" aria-selected={tab === "settings"} onClick={() => setTab("settings")}><Icon name="settings" size={16} />Configurações</button>
        </div>
        <span className="spacer" />
        <span className={s.saveState} aria-live="polite">{dirty ? "Alterações não salvas" : id ? "Tudo salvo" : ""}</span>
        {id && initial.slug && (
          <a className={buttonClass({ variant: "ghost", size: "sm" }, s.desktopOnlyFlex)} href={`/f/${initial.slug}`} target="_blank" rel="noopener">
            <Icon name="eye" size={16} />Ver
          </a>
        )}
        <Button size="sm" onClick={submit} loading={save.isPending} disabled={!dirty && !!id}>Salvar</Button>
      </header>

      {tab === "content" ? (
        <div className={s.builder}>
          <nav className={s.outline} aria-label="Roteiro do formulário">
            <OutlineFixed icon="home" label="Início" sub={draft.title || "Título e descrição"} active={selected === "start"} error={!!errors.title} onSelect={() => select("start")} />
            <OutlineFixed icon="user" label="Dados do cliente" sub="Nome, e-mail e pedido" active={selected === "client"} locked onSelect={() => select("client")} />
            <p className={s.outlineTitle}>Perguntas <span>{draft.questions.length}</span></p>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}
              accessibility={{ screenReaderInstructions: { draggable: "Para reordenar, pressione Espaço na alça, use as setas e Espaço de novo para soltar." } }}>
              <SortableContext items={draft.questions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
                <ol className={s.outlineList}>
                  {draft.questions.map((q, i) => (
                    <OutlineQuestion key={q.id} q={q} n={i + 1} active={selected === q.id} error={!!errors.questions?.[q.id]}
                      onSelect={() => select(q.id)} onType={(t) => setQuestion(withType(q, t))} />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
            <Button variant="ghost" size="sm" icon="plus" className={s.addQuestion} onClick={addQuestion}>Adicionar pergunta</Button>
            <OutlineFixed icon="flag" label="Mensagem final" sub="Depois do envio" active={selected === "end"} onSelect={() => select("end")} />
          </nav>
          {wide && <section className={s.stage} data-stage>{stage}</section>}
          {wide && (
            <aside className={s.previewCol} aria-label="Pré-visualização">
              <p className={s.previewCaption}><Icon name="eye" size={14} />Como o cliente vê</p>
              <div className={s.previewFrame}>{preview}</div>
            </aside>
          )}
        </div>
      ) : (
        <SettingsTab draft={draft} id={id} update={update} onShare={() => draft.slug && share(draft.title, draft.slug)} onDelete={remove} />
      )}

      {!wide && mobileOpen && (
        <Sheet title={current ? `Pergunta ${qIndex + 1}` : selected === "start" ? "Início" : selected === "client" ? "Dados do cliente" : "Mensagem final"}
          onClose={() => setMobileOpen(false)}
          headerAction={<Button size="sm" variant="dark" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Concluir</Button>}>
          <div data-stage>{stage}</div>
          <p className={s.previewCaption}><Icon name="eye" size={14} />Como o cliente vê</p>
          <div className={s.previewFrame}>{preview}</div>
        </Sheet>
      )}
      {shareSheet}
    </div>
  );
}

function OutlineFixed({ icon, label, sub, active, locked, error, onSelect }: {
  icon: "home" | "user" | "flag"; label: string; sub: string; active: boolean; locked?: boolean; error?: boolean; onSelect: () => void;
}) {
  return (
    <button type="button" className={s.outlineItem} aria-current={active || undefined} data-error={error || undefined} onClick={onSelect}>
      <span className={s.outlineIcon}><Icon name={icon} size={16} /></span>
      <span className={s.outlineText}><strong>{label}</strong><small>{sub}</small></span>
      {locked && <Icon name="lock" size={14} className={s.outlineLock} />}
    </button>
  );
}

function OutlineQuestion({ q, n, active, error, onSelect, onType }: {
  q: Question; n: number; active: boolean; error: boolean; onSelect: () => void; onType: (t: Question["type"]) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: q.id });
  return (
    <li ref={setNodeRef} className={s.outlineRow} data-dragging={isDragging || undefined} style={{ transform: CSS.Translate.toString(transform), transition }}>
      {/* O item inteiro seleciona a pergunta (botão "esticado"); o select de tipo fica por cima e funciona sozinho */}
      <div className={`${s.outlineItem} ${s.outlineItemQ}`} aria-current={active || undefined} data-error={error || undefined}>
        <button type="button" className={s.outlineHit} onClick={onSelect} aria-current={active || undefined}
          aria-label={`Pergunta ${n}: ${q.label || "sem texto"}${q.required ? ", obrigatória" : ""}`} />
        <span className={s.outlineNum} aria-hidden="true">{n}</span>
        <span className={s.outlineText} aria-hidden="true">
          <strong className={q.label ? undefined : s.untitled}>{q.label || "Pergunta sem texto"}{q.required && <span className={s.req}> *</span>}</strong>
        </span>
        <span className={s.outlineType}><TypeSelect compact value={q.type} onChange={onType} label={`Tipo da pergunta ${n}`} /></span>
      </div>
      <button type="button" ref={setActivatorNodeRef} className={s.grip} aria-label={`Reordenar pergunta ${n}`} {...attributes} {...listeners}>
        <Icon name="grip" size={16} />
      </button>
    </li>
  );
}

function SettingsTab({ draft, id, update, onShare, onDelete }: {
  draft: FormInput; id?: string; update: (p: Partial<FormInput>) => void; onShare: () => void; onDelete: () => void;
}) {
  const origin = location.origin.replace(/^https?:\/\//, "");
  return (
    <div className={s.settings}>
      <section className={s.settingsCard}>
        <h2>Respostas</h2>
        <Switch label={<span><strong>Aceitando respostas</strong><br /><span className="muted small">Desligado, o link mostra que o formulário está fechado.</span></span>}
          checked={draft.active} onChange={(e) => update({ active: e.target.checked })} />
      </section>
      <section className={s.settingsCard}>
        <h2>Link público</h2>
        {id ? (
          <>
            <Field label="Endereço" help="Só letras minúsculas, números e hífens. Mudar o endereço quebra links já enviados.">
              {(f) => (
                <div className={s.slugRow}>
                  <span className={s.slugPrefix}>{origin}/f/</span>
                  <Input id={f.id} aria-describedby={f.describedBy} compact maxLength={40} value={draft.slug ?? ""}
                    onChange={(e) => update({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} />
                </div>
              )}
            </Field>
            <div className="row">
              <Button variant="outline" size="sm" icon="share" onClick={onShare} disabled={!draft.active}>Enviar link</Button>
              <a className={buttonClass({ variant: "ghost", size: "sm" })} href={`/f/${draft.slug}`} target="_blank" rel="noopener"><Icon name="external" size={16} />Abrir</a>
            </div>
          </>
        ) : (
          <p className="muted small">O link é criado quando você salva o formulário pela primeira vez.</p>
        )}
      </section>
      {id && (
        <section className={`${s.settingsCard} ${s.dangerCard}`}>
          <h2>Excluir formulário</h2>
          <p className="muted small">Só é possível excluir formulários sem pedidos. Para parar de receber respostas, desligue “Aceitando respostas”.</p>
          <div><Button variant="outline" danger size="sm" icon="trash" onClick={onDelete}>Excluir formulário</Button></div>
        </section>
      )}
    </div>
  );
}

