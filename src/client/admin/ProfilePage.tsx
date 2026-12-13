import { type FormEvent, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { type LinkResult, type User, USER_ROLE_LABELS } from "../../shared/types";
import { api, errorMessage } from "../lib/api";
import { isStandalone, useInstallPrompt } from "../lib/pwa";
import { setThemePref, type ThemePref, useThemePref } from "../lib/theme";
import { Button } from "../ui/Button";
import { Field, FloatingInput, focusFirstInvalid, Input } from "../ui/Field";
import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { initials, InstallHelp, PageHeader } from "./Shell";
import { MIN_PASSWORD, PASSWORD_RULE } from "./LoginPage";
import { qk, setSession, useEmailChange, useMe, usePasswordLink, useUpdateProfile } from "./queries";
import s from "./Profile.module.css";

/** Perfil do próprio usuário: nome (direto), e-mail e senha (confirmados por e-mail), instalar app e sair. */
export function ProfilePage() {
  const me = useMe();
  const qc = useQueryClient();
  const install = useInstallPrompt();
  const [editingName, setEditingName] = useState(false);
  const [sheet, setSheet] = useState<"email" | "password" | "install" | null>(null);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setSession(qc, null);
  }

  return (
    <div className={s.wrap}>
      <PageHeader title="Perfil" />

      <section className={s.identity} aria-label="Sua conta">
        <span className={s.avatar} aria-hidden="true">{initials(me.name)}</span>
        <div className={s.identityText}>
          <strong>{me.name}</strong>
          <span>{me.email}</span>
        </div>
        <span className={s.role}>{USER_ROLE_LABELS[me.role]}</span>
      </section>

      <h2 className={s.groupTitle}>Dados de acesso</h2>
      <div className={s.group}>
        {editingName ? (
          <NameForm initial={me.name} onDone={() => setEditingName(false)} />
        ) : (
          <Row icon="user" label="Nome" value={me.name} action="Editar" onAction={() => setEditingName(true)} />
        )}
        <Row icon="mail" label="E-mail" value={me.email} action="Alterar" onAction={() => setSheet("email")} />
        <Row icon="lock" label="Senha e segurança" value="Trocar senha e e-mail de recuperação" action="Abrir" onAction={() => setSheet("password")} />
      </div>

      <h2 className={s.groupTitle}>Aplicativo</h2>
      <div className={s.group}>
        <ThemeRow />
        {!isStandalone() && (
          <button type="button" className={s.rowBtn} onClick={async () => { if (install) await install(); else setSheet("install"); }}>
            <Icon name="download" /><span>Instalar app</span>
          </button>
        )}
        <button type="button" className={`${s.rowBtn} ${s.danger}`} onClick={logout}>
          <Icon name="logout" /><span>Sair</span>
        </button>
      </div>

      {sheet === "email" && <EmailSheet currentEmail={me.email} onClose={() => setSheet(null)} />}
      {sheet === "password" && <PasswordSheet email={me.email} onClose={() => setSheet(null)} />}
      {sheet === "install" && <InstallHelp onClose={() => setSheet(null)} />}
    </div>
  );
}

const THEMES: { id: ThemePref; label: string; icon: IconName }[] = [
  { id: "system", label: "Aparelho", icon: "monitor" },
  { id: "light", label: "Claro", icon: "sun" },
  { id: "dark", label: "Escuro", icon: "moon" },
];

/** Tema salvo neste aparelho; vale na hora. */
function ThemeRow() {
  const pref = useThemePref();
  return (
    <div className={s.themeRow}>
      <span className={s.rowLabel} id="tema-label">Tema</span>
      <div className={s.segmented} role="radiogroup" aria-labelledby="tema-label">
        {THEMES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={pref === t.id} onClick={() => setThemePref(t.id)}>
            <Icon name={t.icon} size={16} />{t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Row({ icon, label, value, action, onAction }: { icon: IconName; label: string; value: string; action: string; onAction: () => void }) {
  return (
    <div className={s.row}>
      <Icon name={icon} />
      <div className={s.rowText}>
        <span className={s.rowLabel}>{label}</span>
        <span className={s.rowValue}>{value}</span>
      </div>
      <Button variant="ghost" size="sm" onClick={onAction} aria-label={`${action} ${label.toLowerCase()}`}>{action}</Button>
    </div>
  );
}

function NameForm({ initial, onDone }: { initial: string; onDone: () => void }) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState("");
  const update = useUpdateProfile();
  const toast = useToast();

  function submit(e: FormEvent) {
    e.preventDefault();
    const v = name.trim();
    if (!v) return setError("Digite o nome.");
    if (v === initial) return onDone();
    update.mutate(v, { onSuccess: () => { toast("Nome atualizado"); onDone(); }, onError: (ex) => setError(errorMessage(ex)) });
  }

  return (
    <form className={s.nameForm} onSubmit={submit} noValidate>
      <Field label="Nome" error={error}>
        {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid || undefined} autoFocus maxLength={80} autoComplete="name"
          value={name} onChange={(e) => { setName(e.target.value); setError(""); }} onKeyDown={(e) => e.key === "Escape" && onDone()} />}
      </Field>
      <div className={s.nameActions}>
        <Button variant="link" onClick={onDone}>Cancelar</Button>
        <Button variant="dark" size="sm" type="submit" loading={update.isPending}>Salvar</Button>
      </div>
    </form>
  );
}

/** Resultado de um pedido que manda link por e-mail. */
function Sent({ to, result, text }: { to: string; result: LinkResult; text: string }) {
  return (
    <div className="stack">
      <p className={s.sent}><Icon name="mail" size={18} /><span>Enviamos um link para <strong>{to}</strong>. {text}</span></p>
      {!result.emailed && result.link && (
        <p className={s.devLink}>O envio de e-mails não está configurado aqui. Use o link: <a href={result.link}>{result.link}</a></p>
      )}
    </div>
  );
}

function EmailSheet({ currentEmail, onClose }: { currentEmail: string; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [result, setResult] = useState<LinkResult | null>(null);
  const change = useEmailChange();
  const formId = "email-change";

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const errs: typeof errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) errs.email = "Digite um e-mail válido.";
    if (!password) errs.password = "Digite a sua senha.";
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstInvalid(form);
    change.mutate({ email: email.trim(), password }, {
      onSuccess: setResult,
      onError: (ex) => { const msg = errorMessage(ex); setErrors(/senha/i.test(msg) ? { password: msg } : { email: msg }); },
    });
  }

  return (
    <Sheet
      variant="sheet"
      title="Alterar e-mail"
      onClose={onClose}
      footer={result ? (
        <Button variant="dark" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Entendi</Button>
      ) : (
        <>
          <Button variant="link" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancelar</Button>
          <Button variant="dark" type="submit" form={formId} loading={change.isPending}>Enviar confirmação</Button>
        </>
      )}
    >
      {result ? (
        <Sent to={email.trim()} result={result} text={`Abra-o para confirmar. Até lá, continue entrando com ${currentEmail}.`} />
      ) : (
        <form id={formId} className="stack" onSubmit={submit} noValidate>
          <p className="muted small">Vamos mandar um link de confirmação para o novo e-mail. A troca só vale depois que você abrir o link.</p>
          <Field label="Novo e-mail" error={errors.email}>
            {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid || undefined} type="email" inputMode="email" autoComplete="email" autoFocus
              value={email} onChange={(e) => { setEmail(e.target.value); setErrors({}); }} />}
          </Field>
          <Field label="Sua senha" error={errors.password}>
            {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid || undefined} type="password" autoComplete="current-password"
              value={password} onChange={(e) => { setPassword(e.target.value); setErrors({}); }} />}
          </Field>
        </form>
      )}
    </Sheet>
  );
}

/** Senha e segurança: e-mail de recuperação, troca com a senha atual e, se ela foi esquecida, link por e-mail. */
function PasswordSheet({ email, onClose }: { email: string; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [saving, setSaving] = useState(false);
  const [linkResult, setLinkResult] = useState<LinkResult | null>(null);
  const send = usePasswordLink();
  const formId = "password-change";

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const dialog = form.closest("dialog");
    const errs: typeof errors = {};
    if (!current) errs.current = "Digite a senha atual.";
    if (next.length < MIN_PASSWORD) errs.next = `Use pelo menos ${MIN_PASSWORD} caracteres.`;
    else if (confirm !== next) errs.confirm = "As senhas não são iguais.";
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstInvalid(form);
    setSaving(true);
    try {
      const r = await api<{ user: User }>("/api/auth/password", { method: "POST", body: { current, next } });
      qc.setQueryData(qk.me, r.user);
      dialog?.close();
      toast("Senha alterada");
    } catch (ex) {
      const msg = errorMessage(ex);
      setErrors(/atual/i.test(msg) ? { current: msg } : { next: msg });
      form.querySelector<HTMLInputElement>(/atual/i.test(msg) ? "#pw-current" : "#pw-next")?.focus();
      setSaving(false);
    }
  }

  return (
    <Sheet
      variant="sheet"
      title="Senha e segurança"
      onClose={onClose}
      footer={linkResult ? (
        <Button variant="dark" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Entendi</Button>
      ) : (
        <>
          <Button variant="link" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancelar</Button>
          <Button variant="dark" type="submit" form={formId} loading={saving}>Trocar senha</Button>
        </>
      )}
    >
      {linkResult ? (
        <Sent to={email} result={linkResult} text="Abra-o para criar a nova senha. O link vale por 1 hora." />
      ) : (
        <div className="stack">
          <div className={s.recovery}>
            <Icon name="mail" />
            <div>
              <span className={s.rowLabel}>E-mail de recuperação</span>
              <strong>{email}</strong>
              <span className="muted small">Links para criar uma senha nova chegam aqui.</span>
            </div>
          </div>
          <form id={formId} className="stack" onSubmit={submit} noValidate>
            <input type="email" autoComplete="username" value={email} readOnly hidden />
            <FloatingInput id="pw-current" type="password" label="Senha atual" reveal autoComplete="current-password" autoFocus
              value={current} error={errors.current} onChange={(e) => { setCurrent(e.target.value); setErrors({}); }} />
            <FloatingInput id="pw-next" type="password" label="Nova senha" help={PASSWORD_RULE} reveal autoComplete="new-password"
              value={next} error={errors.next} onChange={(e) => { setNext(e.target.value); setErrors({}); }} />
            <FloatingInput id="pw-confirm" type="password" label="Confirmar nova senha" reveal autoComplete="new-password"
              value={confirm} error={errors.confirm} onChange={(e) => { setConfirm(e.target.value); setErrors({}); }} />
          </form>
          <p className="muted small">
            Esqueceu a senha atual?{" "}
            <button type="button" className={s.inlineLink} disabled={send.isPending}
              onClick={() => send.mutate(undefined, { onSuccess: setLinkResult, onError: (ex) => toast(errorMessage(ex), { type: "error" }) })}>
              Receber um link por e-mail
            </button>
          </p>
        </div>
      )}
    </Sheet>
  );
}
