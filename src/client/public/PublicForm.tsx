import { type FormEvent, useEffect, useRef, useState } from "react";
import type { AnswerValue, PublicFormData, Question } from "../../shared/types";
import { api, ApiError, errorMessage } from "../lib/api";
import { Button } from "../ui/Button";
import { Choice, choicesClass, Field, FloatingInput, Input, Select, Textarea } from "../ui/Field";
import { EmptyState, Skeleton } from "../ui/Feedback";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import { ImageUploader, type UploadItem } from "./ImageUploader";
import s from "./PublicForm.module.css";

const slug = location.pathname.split("/").filter(Boolean)[1] ?? "";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Errors = Record<string, string>;

export function PublicForm() {
  const [form, setForm] = useState<PublicFormData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    api<PublicFormData>(`/api/public/forms/${encodeURIComponent(slug)}`)
      .then((f) => { setForm(f); document.title = f.title; })
      .catch((e) => setLoadError(errorMessage(e)));
  }, []);

  return (
    <div className={s.page}>
      <header className={s.top}><Logo /></header>
      <main className={s.main}>
        {loadError ? (
          <EmptyState icon="alert" title="Formulário indisponível" text={loadError} />
        ) : done !== null ? (
          <Success message={done} />
        ) : !form ? (
          <><Skeleton style={{ height: 40, width: "70%" }} /><Skeleton style={{ height: 240, marginTop: 24 }} /></>
        ) : (
          <BriefingForm form={form} onDone={setDone} />
        )}
      </main>
    </div>
  );
}

function Success({ message }: { message: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { ref.current?.focus(); window.scrollTo(0, 0); }, []);
  return (
    <div className={s.success} role="status">
      <div className={s.successIcon}><Icon name="check" size={36} /></div>
      <h1 ref={ref} tabIndex={-1}>Briefing enviado</h1>
      <p>{message}</p>
    </div>
  );
}

function BriefingForm({ form, onDone }: { form: PublicFormData; onDone: (msg: string) => void }) {
  const [contact, setContact] = useState({ client_name: "", client_email: "", title: "" });
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [uploads, setUploads] = useState<Record<string, UploadItem[]>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [summary, setSummary] = useState("");
  const [sending, setSending] = useState(false);
  const honeypot = useRef<HTMLInputElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  const pending = Object.values(uploads).flat().filter((u) => u.status === "uploading").length;
  const clearError = (key: string) => errors[key] && setErrors(({ [key]: _, ...rest }) => rest);
  const setAnswer = (id: string, v: AnswerValue) => { setAnswers((a) => ({ ...a, [id]: v })); clearError(id); };

  function collect() {
    const out: Record<string, AnswerValue> = {};
    for (const q of form.questions) {
      out[q.id] = q.type === "images"
        ? (uploads[q.id] ?? []).filter((u) => u.status === "done").map((u) => u.id!)
        : typeof answers[q.id] === "string" ? (answers[q.id] as string).trim() : answers[q.id] ?? "";
    }
    return out;
  }

  function validate(values: Record<string, AnswerValue>): Errors {
    const e: Errors = {};
    if (!contact.client_name.trim()) e.client_name = "Informe seu nome.";
    if (!EMAIL.test(contact.client_email.trim())) e.client_email = "Informe um e-mail válido.";
    if (!contact.title.trim()) e.title = "Dê um nome para o pedido.";
    for (const q of form.questions) {
      const v = values[q.id];
      const empty = v == null || v === "" || (Array.isArray(v) && !v.length);
      if (q.required && empty) e[q.id] = q.type === "images" ? "Envie ao menos uma imagem." : "Resposta obrigatória.";
      else if (!empty && q.type === "email" && !EMAIL.test(String(v))) e[q.id] = "E-mail inválido.";
      else if (!empty && q.type === "url" && !/^https?:\/\/\S+$/.test(String(v))) e[q.id] = "Comece o link com https://";
      if (q.type === "images" && uploads[q.id]?.some((u) => u.status === "error")) e[q.id] = "Remova as imagens com erro antes de enviar.";
    }
    return e;
  }

  function showErrors(e: Errors) {
    setErrors(e);
    const n = Object.keys(e).length;
    setSummary(`${n === 1 ? "1 campo precisa" : `${n} campos precisam`} de atenção.`);
    // Leva o foco ao primeiro campo com erro
    requestAnimationFrame(() => {
      const first = document.querySelector<HTMLElement>(`[data-q="${CSS.escape(Object.keys(e)[0])}"]`);
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      first?.querySelector<HTMLElement>("input, textarea, select")?.focus({ preventScroll: true });
    });
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (pending) { setSummary(""); return; }
    const values = collect();
    const e = validate(values);
    if (Object.keys(e).length) return showErrors(e);
    setSummary("");
    setSending(true);
    try {
      const res = await api<{ message: string }>(`/api/public/forms/${slug}/submissions`, {
        method: "POST",
        body: { ...contact, website: honeypot.current?.value, answers: values },
      });
      onDone(res.message);
    } catch (err) {
      setSending(false);
      if (err instanceof ApiError && err.details?.fields) showErrors(err.details.fields);
      else { setSummary(errorMessage(err)); requestAnimationFrame(() => summaryRef.current?.focus()); }
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className={s.intro}>
        <h1>{form.title}</h1>
        {form.description && <p>{form.description}</p>}
        <p className="small"><span className={s.req}>*</span> Campos obrigatórios</p>
      </div>

      {summary && (
        <div className={s.summary} role="alert" tabIndex={-1} ref={summaryRef}>
          <Icon name="alert" /><strong>{summary}</strong>
        </div>
      )}

      <section className={s.section} aria-labelledby="sec-contato">
        <h2 className={s.sectionTitle} id="sec-contato">Seus dados</h2>
        <div className="stack">
          {([
            ["client_name", "Nome", "text", "name", 120],
            ["client_email", "E-mail", "email", "email", 200],
            ["title", "Nome do pedido ou projeto", "text", "off", 200],
          ] as const).map(([key, label, type, autoComplete, max]) => (
            <div key={key} data-q={key}>
              <FloatingInput
                id={key}
                label={label}
                type={type}
                inputMode={type === "email" ? "email" : undefined}
                autoComplete={autoComplete}
                maxLength={max}
                required
                value={contact[key]}
                error={errors[key]}
                onChange={(e) => { setContact((c) => ({ ...c, [key]: e.target.value })); clearError(key); }}
              />
            </div>
          ))}
        </div>
      </section>

      {form.questions.length > 0 && (
        <section className={s.section} aria-labelledby="sec-briefing">
          <h2 className={s.sectionTitle} id="sec-briefing">Briefing</h2>
          <div className={s.questions}>
            {form.questions.map((q) => (
              <div key={q.id} data-q={q.id}>
                <QuestionField
                  q={q}
                  value={answers[q.id]}
                  error={errors[q.id]}
                  onChange={(v) => setAnswer(q.id, v)}
                  uploader={(ids) => (
                    <ImageUploader
                      slug={slug}
                      maxFiles={q.config.max_files ?? 5}
                      maxBytes={form.limits.max_upload_bytes}
                      types={form.limits.image_types}
                      labelId={ids.labelId}
                      describedBy={ids.describedBy}
                      items={uploads[q.id] ?? []}
                      onChange={(fn) => { setUploads((u) => ({ ...u, [q.id]: fn(u[q.id] ?? []) })); clearError(q.id); }}
                      onError={(msg) => setErrors((e) => ({ ...e, [q.id]: msg }))}
                    />
                  )}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      <div className={s.honeypot} aria-hidden="true">
        <label>Website <input ref={honeypot} name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>

      <div className={s.footer}>
        <Button type="submit" block loading={sending} disabled={pending > 0}>Enviar briefing</Button>
        <span className={s.status} aria-live="polite">{pending ? `Enviando ${pending} ${pending === 1 ? "imagem" : "imagens"}…` : ""}</span>
      </div>
    </form>
  );
}

interface QuestionFieldProps {
  q: Question;
  value: AnswerValue | undefined;
  error?: string;
  onChange: (v: AnswerValue) => void;
  uploader: (ids: { labelId: string; describedBy?: string }) => React.ReactNode;
}

function QuestionField({ q, value, error, onChange, uploader }: QuestionFieldProps) {
  const common = { label: q.label, help: q.help || undefined, error, required: q.required };
  const choices = q.config.choices ?? [];

  if (q.type === "single_choice" || q.type === "multiple_choice") {
    const multi = q.type === "multiple_choice";
    const selected = multi ? ((value as string[]) ?? []) : value;
    return (
      <Field {...common} as="fieldset" label={<>{q.label}{multi && <span className="muted small" style={{ fontWeight: 400 }}> (escolha quantas quiser)</span>}</>}>
        {() => (
          <div className={choicesClass}>
            {choices.map((c) => (
              <Choice
                key={c}
                type={multi ? "checkbox" : "radio"}
                name={q.id}
                value={c}
                label={c}
                checked={multi ? (selected as string[]).includes(c) : selected === c}
                onChange={(e) => {
                  if (!multi) return onChange(c);
                  const cur = selected as string[];
                  onChange(e.target.checked ? [...cur, c] : cur.filter((x) => x !== c));
                }}
              />
            ))}
          </div>
        )}
      </Field>
    );
  }

  if (q.type === "images") {
    return (
      <Field {...common} as="div">
        {(f) => uploader({ labelId: `${f.id}-label`, describedBy: f.describedBy })}
      </Field>
    );
  }

  return (
    <Field {...common}>
      {(f) => {
        const props = {
          id: f.id,
          "aria-describedby": f.describedBy,
          "aria-invalid": f.invalid || undefined,
          required: q.required,
          value: (value as string) ?? "",
        };
        const set = (e: { target: { value: string } }) => onChange(e.target.value);
        switch (q.type) {
          case "long_text": return <Textarea {...props} maxLength={10000} onChange={set} />;
          case "dropdown":
            return (
              <Select {...props} onChange={set}>
                <option value="">Selecione…</option>
                {choices.map((c) => <option key={c}>{c}</option>)}
              </Select>
            );
          case "date": return <Input {...props} type="date" onChange={set} />;
          case "number": return <Input {...props} type="number" inputMode="decimal" step="any" onChange={set} />;
          case "email": return <Input {...props} type="email" inputMode="email" autoComplete="email" onChange={set} />;
          case "phone": return <Input {...props} type="tel" inputMode="tel" autoComplete="tel" onChange={set} />;
          case "url": return <Input {...props} type="url" inputMode="url" placeholder="https://" onChange={set} />;
          default: return <Input {...props} maxLength={500} onChange={set} />;
        }
      }}
    </Field>
  );
}
