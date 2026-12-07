import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { type AnswerValue, formatCPF, formatPhone, isCPF, isPhoneBR, type PublicFormData, type Question } from "../../shared/types";
import { api, ApiError, errorMessage } from "../lib/api";
import { Button } from "../ui/Button";
import { Choice, choicesClass, Field, FloatingInput, Input, Select, Textarea } from "../ui/Field";
import { EmptyState, Skeleton } from "../ui/Feedback";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import { ImageUploader, type UploadItem } from "./ImageUploader";
import { coverSrc, endSrc } from "../../shared/imageLibrary";
import s from "./PublicForm.module.css";

const slug = location.pathname.split("/").filter(Boolean)[1] ?? "";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DRAFT_KEY = `briefing-draft:${slug}`;

type Errors = Record<string, string>;
type Contact = { client_name: string; client_email: string; client_phone: string; client_cpf: string; title: string };
const EMPTY_CONTACT: Contact = { client_name: "", client_email: "", client_phone: "", client_cpf: "", title: "" };
/** Etapas: abertura → seus dados → uma pergunta por etapa. */
type Step = { kind: "intro" } | { kind: "contact" } | { kind: "question"; q: Question; n: number };

export function PublicForm() {
  const [form, setForm] = useState<PublicFormData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    api<PublicFormData>(`/api/public/forms/${encodeURIComponent(slug)}`)
      .then((f) => { setForm(f); document.title = f.title; })
      .catch((e) => setLoadError(errorMessage(e)));
  }, []);

  if (loadError || done !== null || !form) {
    return (
      <div className={s.page}>
        <header className={s.top}><Logo /></header>
        <main className={s.main}>
          {loadError ? <EmptyState icon="alert" title="Formulário indisponível" text={loadError} />
            : done !== null ? <Success message={done} image={endSrc(form?.end_image ?? "")} />
            : <><Skeleton style={{ height: 40, width: "70%" }} /><Skeleton style={{ height: 240, marginTop: 24 }} /></>}
        </main>
      </div>
    );
  }
  return <StepForm form={form} onDone={(m) => { sessionStorage.removeItem(DRAFT_KEY); setDone(m); }} />;
}

function Success({ message, image }: { message: string; image: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { ref.current?.focus(); window.scrollTo(0, 0); navigator.vibrate?.([10, 40, 14]); }, []);
  return (
    <div className={s.success} role="status">
      <div className={s.successArt}>
        <img src={image} alt="" width={360} height={360} />
        <Confetti burst={1} count={28} />
      </div>
      <h1 ref={ref} tabIndex={-1}>Briefing enviado!</h1>
      <p>{message}</p>
      <p className={s.successNote}>Agradecemos a confiança. Agora é com a gente ♥</p>
    </div>
  );
}

// ---------- Pequenas recompensas ao avançar: confete de papel + adesivo de incentivo
const PAPER = ["#fd0256", "#fe6799", "#ffccdd", "#903cb4", "#fe9abb", "#c9a46c"];

/** Explosão de corações e tirinhas de papel nas cores da marca. Some sozinha; desligada em "reduzir movimento". */
function Confetti({ burst, count = 18 }: { burst: number; count?: number }) {
  const pieces = useMemo(() => Array.from({ length: count }, (_, i) => {
    const a = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const dist = 70 + Math.random() * 110;
    return {
      x: Math.cos(a) * dist, y: Math.sin(a) * dist * 0.75 - 40, r: Math.random() * 540 - 270,
      d: 650 + Math.random() * 450, c: PAPER[i % PAPER.length], heart: i % 3 === 0, s: 0.7 + Math.random() * 0.7,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [burst, count]);
  if (!burst) return null;
  return (
    <div className={s.confetti} key={burst} aria-hidden="true">
      {pieces.map((p, i) => (
        <span key={i} className={p.heart ? s.pieceHeart : s.piece}
          style={{ "--x": `${p.x}px`, "--y": `${p.y}px`, "--r": `${p.r}deg`, "--d": `${p.d}ms`, "--c": p.c, "--s": p.s } as React.CSSProperties}>
          {p.heart ? "♥" : ""}
        </span>
      ))}
    </div>
  );
}

const CHEERS = ["Ótimo começo!", "Anotado com carinho!", "Isso ajuda muito!", "Que ideia boa!", "Seguimos juntos!", "Adoramos saber disso!"];
function cheerFor(to: number, total: number, from: number) {
  if (to === 1) return "Vamos lá! Começando pelo básico";
  if (to === total) return "Última etapa! Você arrasou";
  if (from / total < 0.5 && to / total >= 0.5) return "Metade do caminho!";
  if (to / total >= 0.75) return "Quase lá!";
  return CHEERS[(to - 2) % CHEERS.length];
}

function loadDraft(): { contact: Contact; answers: Record<string, AnswerValue> } | null {
  try { return JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null"); } catch { return null; }
}

function StepForm({ form, onDone }: { form: PublicFormData; onDone: (msg: string) => void }) {
  const draft = useMemo(loadDraft, []);
  const [contact, setContact] = useState<Contact>({ ...EMPTY_CONTACT, ...draft?.contact });
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(draft?.answers ?? {});
  const [uploads, setUploads] = useState<Record<string, UploadItem[]>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [sending, setSending] = useState(false);
  const [alert, setAlert] = useState("");
  const [burst, setBurst] = useState(0);
  const [cheer, setCheer] = useState("");
  const honeypot = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const steps = useMemo<Step[]>(() => [
    { kind: "intro" }, { kind: "contact" },
    ...form.questions.map((q, i) => ({ kind: "question" as const, q, n: i + 1 })),
  ], [form.questions]);
  const step = steps[index];
  const isLast = index === steps.length - 1;
  const total = steps.length - 1; // a abertura não conta no progresso
  const pending = Object.values(uploads).flat().filter((u) => u.status === "uploading").length;

  // Rascunho na sessão: recarregar a página não perde o que já foi digitado (imagens precisam ser reenviadas)
  useEffect(() => { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ contact, answers })); }, [contact, answers]);

  // Ao trocar de etapa, o foco vai para o primeiro campo (ou para o título, em toque)
  useEffect(() => {
    const root = bodyRef.current;
    if (!root) return;
    window.scrollTo({ top: 0 });
    const field = root.querySelector<HTMLElement>("input:not([type=hidden]):not([tabindex='-1']), textarea, select");
    const heading = root.querySelector<HTMLElement>("h1, h2, legend, label");
    if (index > 0 && field && matchMedia("(pointer: fine)").matches) field.focus({ preventScroll: true });
    else (root.querySelector<HTMLElement>("[data-step-title]") ?? heading)?.focus({ preventScroll: true });
  }, [index]);

  // Enter avança de qualquer lugar da etapa (exceto em textarea, botões, links e listas de opções)
  const nextRef = useRef<() => void>(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement;
      const inChoice = t.matches("input[type=radio], input[type=checkbox]");
      // Atalho de letra (A, B, C…) marca a opção correspondente, como no Typeform
      if (/^[a-z]$/i.test(e.key) && (inChoice || !t.closest("input, textarea, select, [contenteditable]"))) {
        const opts = bodyRef.current?.querySelectorAll<HTMLInputElement>("input[type=radio], input[type=checkbox]");
        const opt = opts?.[e.key.toUpperCase().charCodeAt(0) - 65];
        if (opt) { e.preventDefault(); opt.click(); opt.focus(); }
        return;
      }
      if (e.key !== "Enter" || e.shiftKey) return;
      if (!inChoice && t.closest("textarea, button, a, select, input, [role=listbox], dialog")) return;
      e.preventDefault();
      nextRef.current();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const clearError = (key: string) => errors[key] && setErrors(({ [key]: _, ...rest }) => rest);
  const setAnswer = (id: string, v: AnswerValue) => { setAnswers((a) => ({ ...a, [id]: v })); clearError(id); setAlert(""); };

  const valueOf = (q: Question): AnswerValue => q.type === "images"
    ? (uploads[q.id] ?? []).filter((u) => u.status === "done").map((u) => u.id!)
    : typeof answers[q.id] === "string" ? (answers[q.id] as string).trim() : answers[q.id] ?? "";

  function validateStep(st: Step): Errors {
    const e: Errors = {};
    if (st.kind === "contact") {
      if (contact.client_name.trim().split(/\s+/).length < 2) e.client_name = "Informe seu nome completo.";
      if (!EMAIL.test(contact.client_email.trim())) e.client_email = "Informe um e-mail válido.";
      if (!isPhoneBR(contact.client_phone)) e.client_phone = "Informe um telefone com DDD.";
      if (contact.client_cpf.trim() && !isCPF(contact.client_cpf)) e.client_cpf = "Confira o CPF (ou deixe em branco).";
      if (!contact.title.trim()) e.title = "Dê um nome para o pedido.";
    }
    if (st.kind === "question") {
      const { q } = st;
      const v = valueOf(q);
      const empty = v == null || v === "" || (Array.isArray(v) && !v.length);
      if (q.required && empty) e[q.id] = q.type === "images" ? "Envie ao menos uma imagem." : "Esta resposta é obrigatória.";
      else if (!empty && q.type === "email" && !EMAIL.test(String(v))) e[q.id] = "E-mail inválido.";
      else if (!empty && q.type === "url" && !/^https?:\/\/\S+$/.test(String(v))) e[q.id] = "Comece o link com https://";
      if (q.type === "images" && uploads[q.id]?.some((u) => u.status === "error")) e[q.id] = "Remova as imagens com erro para continuar.";
    }
    return e;
  }

  function go(to: number, celebrate = false) {
    const target = Math.max(0, Math.min(steps.length - 1, to));
    setDir(target > index ? 1 : -1);
    setAlert("");
    if (celebrate && target > index) {
      setBurst(Date.now());
      setCheer(cheerFor(target, total, index));
      navigator.vibrate?.(12);
    } else setCheer("");
    setIndex(target);
  }

  // O adesivo de incentivo some sozinho
  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => setCheer(""), 2200);
    return () => clearTimeout(t);
  }, [cheer, burst]);

  function focusFirstError() {
    requestAnimationFrame(() => bodyRef.current?.querySelector<HTMLElement>("[aria-invalid=true], fieldset input, [role=group] input")?.focus());
  }

  function next(ev?: FormEvent) {
    ev?.preventDefault();
    const e = validateStep(step);
    if (Object.keys(e).length) { setErrors((x) => ({ ...x, ...e })); focusFirstError(); return; }
    if (!isLast) return go(index + 1, true);
    submit();
  }

  nextRef.current = () => next();

  async function submit() {
    if (pending) { setAlert(`Aguarde: enviando ${pending} ${pending === 1 ? "imagem" : "imagens"}…`); return; }
    // Revalida tudo: volta para a primeira etapa com problema
    for (let i = 1; i < steps.length; i++) {
      const e = validateStep(steps[i]);
      if (Object.keys(e).length) { setErrors((x) => ({ ...x, ...e })); go(i); return; }
    }
    const values = Object.fromEntries(form.questions.map((q) => [q.id, valueOf(q)]));
    setSending(true);
    try {
      const res = await api<{ message: string }>(`/api/public/forms/${slug}/submissions`, {
        method: "POST",
        body: { ...contact, website: honeypot.current?.value, answers: values },
      });
      onDone(res.message);
    } catch (err) {
      setSending(false);
      const fields = err instanceof ApiError ? err.details?.fields : undefined;
      if (fields) {
        setErrors(fields);
        const first = Object.keys(fields)[0];
        const at = steps.findIndex((st) => (st.kind === "question" && st.q.id === first) || (st.kind === "contact" && first in contact));
        if (at > 0) go(at);
      } else setAlert(errorMessage(err));
    }
  }

  const progress = Math.round((index / total) * 100);
  const minutes = Math.max(1, Math.round((form.questions.length * 30 + 45) / 60));

  let body: ReactNode;
  if (step.kind === "intro") {
    body = (
      <div className={s.introStep}>
        <div className={s.introArt} style={{ backgroundImage: `url("${coverSrc(form.cover_image)}")` }} aria-hidden="true" />
        <div className={s.introText}>
          <span className={s.introKicker}>✂ Briefing · Papeloteca</span>
          <h1 data-step-title tabIndex={-1}>{form.title}</h1>
          {form.description && <p className={s.lead}>{form.description}</p>}
          <p className={s.meta}><Icon name="calendar" size={16} />Leva cerca de {minutes} min · {form.questions.length + 1} etapas<span className={s.keyHint}> · pressione Enter para avançar</span></p>
        </div>
      </div>
    );
  } else if (step.kind === "contact") {
    body = (
      <fieldset className={s.stepFieldset}>
        <legend className={s.stepTitle} data-step-title tabIndex={-1}>
          <span className={s.stepNum}>1 <Icon name="left" size={14} className={s.arrow} /></span>Primeiro, seus dados
        </legend>
        <p className={s.stepHelp}>Para a gente saber com quem falar sobre o pedido.</p>
        <div className="stack">
          {([
            ["client_name", "Nome completo", "text", "name", 120, undefined, true],
            ["client_email", "E-mail", "email", "email", 200, "email", true],
            ["client_phone", "Telefone / WhatsApp com DDD", "tel", "tel", 16, "tel", true],
            ["client_cpf", "CPF (opcional)", "text", "off", 14, "numeric", false],
            ["title", "Nome do pedido ou projeto", "text", "off", 200, undefined, true],
          ] as const).map(([key, label, type, autoComplete, max, inputMode, required]) => (
            <FloatingInput key={key} id={key} label={label} type={type} inputMode={inputMode}
              autoComplete={autoComplete} maxLength={max} required={required} value={contact[key]} error={errors[key]}
              onChange={(e) => {
                const v = key === "client_phone" ? formatPhone(e.target.value) : key === "client_cpf" ? formatCPF(e.target.value) : e.target.value;
                setContact((c) => ({ ...c, [key]: v })); clearError(key);
              }} />
          ))}
        </div>
      </fieldset>
    );
  } else {
    const { q, n } = step;
    body = (
      <QuestionField
        q={q} n={n + 1} value={answers[q.id]} error={errors[q.id]} onChange={(v) => setAnswer(q.id, v)}
        onEnter={() => next()}
        uploader={(ids) => (
          <ImageUploader slug={slug} maxFiles={q.config.max_files ?? 5} maxBytes={form.limits.max_upload_bytes} types={form.limits.image_types}
            labelId={ids.labelId} describedBy={ids.describedBy} items={uploads[q.id] ?? []}
            onChange={(fn) => { setUploads((u) => ({ ...u, [q.id]: fn(u[q.id] ?? []) })); clearError(q.id); }}
            onError={(msg) => setErrors((e) => ({ ...e, [q.id]: msg }))} />
        )}
      />
    );
  }

  return (
    <div className={s.stepPage} data-intro={step.kind === "intro" || undefined}>
      <header className={s.stepTop}>
        <Logo />
        {index > 0 && <span className={s.counter}>Etapa {index} de {total}</span>}
      </header>
      <div className={s.progressTrack} role="progressbar" aria-label="Progresso do briefing" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
        <span style={{ width: `${progress}%` }} />
        <i className={s.progressHeart} style={{ left: `${progress}%` }} aria-hidden="true">♥</i>
      </div>

      <form className={s.stepForm} onSubmit={next} noValidate>
        <div className={s.sheetWrap}>
          {cheer && <span key={burst} className={s.cheer} role="status">{cheer}</span>}
          <Confetti burst={burst} />
          <div key={index} ref={bodyRef} className={step.kind === "intro" ? s.stepBody : `${s.stepBody} ${s.sheet}`} data-dir={dir}>
            {step.kind !== "intro" && <span className={s.sheetTape} aria-hidden="true" />}
            {body}
          </div>
        </div>

        {alert && <p className={s.alert} role="alert"><Icon name="alert" size={18} />{alert}</p>}

        <div className={s.honeypot} aria-hidden="true">
          <label>Website <input ref={honeypot} name="website" tabIndex={-1} autoComplete="off" /></label>
        </div>

        <div className={s.stepNav}>
          {index > 0 && <Button variant="ghost" icon="left" onClick={() => go(index - 1)}>Voltar</Button>}
          <span className="spacer" />
          <span className={s.enterHint} aria-hidden="true">{step.kind === "question" && step.q.type === "long_text" ? "Ctrl + Enter ↵" : "Enter ↵"}</span>
          <Button type="submit" loading={sending} disabled={isLast && pending > 0}>
            {index === 0 ? "Começar" : isLast ? "Enviar briefing" : "Continuar"}
          </Button>
        </div>
        <span className="sr-only" aria-live="polite">{pending ? `Enviando ${pending} ${pending === 1 ? "imagem" : "imagens"}` : ""}</span>
      </form>
    </div>
  );
}

interface QuestionFieldProps {
  q: Question;
  n: number;
  value: AnswerValue | undefined;
  error?: string;
  onChange: (v: AnswerValue) => void;
  onEnter: () => void;
  uploader: (ids: { labelId: string; describedBy?: string }) => ReactNode;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function QuestionField({ q, n, value, error, onChange, onEnter, uploader }: QuestionFieldProps) {
  const title = (
    <span data-step-title tabIndex={-1} className={s.titleInner}>
      <span className={s.stepNum}>{n} <Icon name="left" size={14} className={s.arrow} /></span>{q.label}
    </span>
  );
  const common = { label: title, help: q.help || undefined, error, required: q.required, className: s.stepField };
  const choices = q.config.choices ?? [];

  if (q.type === "single_choice" || q.type === "multiple_choice") {
    const multi = q.type === "multiple_choice";
    const selected = multi ? ((value as string[]) ?? []) : value;
    return (
      <Field {...common} as="fieldset" help={[q.help, multi ? "Escolha quantas quiser." : ""].filter(Boolean).join(" ") || undefined}>
        {() => (
          <div className={`${choicesClass} ${s.letterChoices}`}>
            {choices.map((c, i) => (
              <Choice
                key={c} type={multi ? "checkbox" : "radio"} name={q.id} value={c}
                label={<><span className={s.letter} aria-hidden="true">{LETTERS[i]}</span>{c}</>}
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
    return <Field {...common} as="div">{(f) => uploader({ labelId: `${f.id}-label`, describedBy: f.describedBy })}</Field>;
  }

  return (
    <Field {...common}>
      {(f) => {
        const props = { id: f.id, "aria-describedby": f.describedBy, "aria-invalid": f.invalid || undefined, required: q.required, value: (value as string) ?? "" };
        const set = (e: { target: { value: string } }) => onChange(e.target.value);
        switch (q.type) {
          case "long_text":
            return <Textarea {...props} rows={5} maxLength={10000} onChange={set}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onEnter(); } }} />;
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
