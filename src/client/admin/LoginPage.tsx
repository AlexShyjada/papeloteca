import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { InviteInfo, User } from "../../shared/types";
import { api, errorMessage } from "../lib/api";
import { Button, buttonClass } from "../ui/Button";
import { FloatingInput } from "../ui/Field";
import { Logo } from "../ui/Logo";
import s from "./LoginPage.module.css";

/**
 * Layout das telas de acesso. Identidade de papelaria criativa (insumos Mimo Crafts):
 * foto "flat lay" de materiais gerada no Magnific, papel pontilhado de bullet journal e fita washi.
 * Desktop: formulário à esquerda + painel com a foto. Celular: a foto vira uma faixa no topo.
 */
function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className={s.page}>
      <div className={s.banner} aria-hidden="true" />
      <section className={s.formSide}>
        <div className={s.logo}><Logo /></div>
        <div className={s.box}>
          <span className={s.tape} aria-hidden="true" />
          {children}
        </div>
        <p className={s.foot}>© Papeloteca</p>
      </section>
      <aside className={s.brandSide} aria-hidden="true">
        <div className={s.tag}>
          <span className={s.tagTape} aria-hidden="true" />
          <p className={s.tagKicker}>✂ papelaria criativa</p>
          <p className={s.tagline}>Cada detalhe cortado,<br />colado e pensado<br />com carinho.</p>
          <p className={s.tagSub}>Papel, cola, tesoura e muito capricho <span className={s.heart}>♥</span></p>
        </div>
      </aside>
    </main>
  );
}

export function LoginPage({ onSuccess }: { onSuccess: (user: User, password: string) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [loading, setLoading] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) errs.email = "Digite um e-mail válido.";
    if (!password) errs.password = "Digite a senha.";
    setErrors(errs);
    if (errs.email) return emailRef.current?.focus();
    if (errs.password) return passRef.current?.focus();
    setLoading(true);
    try {
      const { user } = await api<{ user: User }>("/api/auth/login", { method: "POST", body: { email: email.trim(), password } });
      onSuccess(user, password);
    } catch (ex) {
      setErrors({ form: errorMessage(ex) });
      setLoading(false);
      passRef.current?.select();
    }
  }

  return (
    <AuthLayout>
      <h1>Que bom te ver de novo!</h1>
      <p className={s.sub}>Entre com seu e-mail e senha.</p>
      <form className="stack" onSubmit={submit} noValidate>
        <FloatingInput
          ref={emailRef} id="email" type="email" label="E-mail" autoComplete="username" inputMode="email" autoFocus
          value={email} error={errors.email} onChange={(e) => { setEmail(e.target.value); setErrors({}); }}
        />
        <FloatingInput
          ref={passRef} id="password" type="password" label="Senha" autoComplete="current-password"
          value={password} error={errors.password ?? errors.form} onChange={(e) => { setPassword(e.target.value); setErrors({}); }}
        />
        <Button type="submit" block loading={loading} className={s.submit}>Entrar</Button>
      </form>
    </AuthLayout>
  );
}

/** Primeiro acesso ou senha resetada: o usuário define a própria senha antes de usar o painel. */
export function ForcePasswordPage({ user, currentPassword, onDone, onCancel }: {
  user: User; currentPassword?: string; onDone: (user: User) => void; onCancel: () => void;
}) {
  const [current, setCurrent] = useState(currentPassword ?? "");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const errs: typeof errors = {};
    if (!current) errs.current = "Digite a senha temporária.";
    if (next.length < 8) errs.next = "Use pelo menos 8 caracteres.";
    else if (next === current) errs.next = "Escolha uma senha diferente da temporária.";
    if (!errs.next && confirm !== next) errs.confirm = "As senhas não são iguais.";
    setErrors(errs);
    if (Object.keys(errs).length) return form.querySelector<HTMLInputElement>("[aria-invalid=true]")?.focus();
    setLoading(true);
    try {
      const res = await api<{ user: User }>("/api/auth/password", { method: "POST", body: { current, next } });
      onDone(res.user);
    } catch (ex) {
      const msg = errorMessage(ex);
      setErrors(/atual|temporária/i.test(msg) ? { current: "A senha temporária está incorreta." } : { next: msg });
      setLoading(false);
    }
  }

  return (
    <AuthLayout>
      <h1>Defina sua senha</h1>
      <p className={s.sub}>Olá, {user.name}. Você entrou com uma senha temporária. Crie a sua para continuar.</p>
      <form className="stack" onSubmit={submit} noValidate>
        <input type="email" autoComplete="username" value={user.email} readOnly hidden />
        {!currentPassword && (
          <FloatingInput id="current" type="password" label="Senha temporária" autoComplete="current-password" autoFocus
            value={current} error={errors.current} onChange={(e) => { setCurrent(e.target.value); setErrors({}); }} />
        )}
        <FloatingInput id="next" type="password" label="Nova senha (mín. 8 caracteres)" autoComplete="new-password" autoFocus={!!currentPassword}
          value={next} error={errors.next ?? (currentPassword ? errors.current : undefined)} onChange={(e) => { setNext(e.target.value); setErrors({}); }} />
        <FloatingInput id="confirm" type="password" label="Confirmar nova senha" autoComplete="new-password"
          value={confirm} error={errors.confirm} onChange={(e) => { setConfirm(e.target.value); setErrors({}); }} />
        <Button type="submit" block loading={loading} className={s.submit}>Salvar e entrar</Button>
      </form>
      <button type="button" className={s.link} onClick={onCancel}>Entrar com outra conta</button>
    </AuthLayout>
  );
}

/** Página aberta pelo link do e-mail: a pessoa cria a própria senha (convite ou redefinição). */
export function AcceptInvitePage({ token, onDone }: { token: string; onDone: (user: User) => void }) {
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [loadError, setLoadError] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ next?: string; confirm?: string; form?: string }>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api<InviteInfo>(`/api/auth/invite/${encodeURIComponent(token)}`).then(setInfo).catch((e) => setLoadError(errorMessage(e)));
  }, [token]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const errs: typeof errors = {};
    if (next.length < 8) errs.next = "Use pelo menos 8 caracteres.";
    else if (confirm !== next) errs.confirm = "As senhas não são iguais.";
    setErrors(errs);
    if (Object.keys(errs).length) return form.querySelector<HTMLInputElement>("[aria-invalid=true]")?.focus();
    setLoading(true);
    try {
      const res = await api<{ user: User }>(`/api/auth/invite/${encodeURIComponent(token)}`, { method: "POST", body: { password: next } });
      history.replaceState(null, "", "/");
      onDone(res.user);
    } catch (ex) {
      setErrors({ form: errorMessage(ex) });
      setLoading(false);
    }
  }

  if (loadError) {
    return (
      <AuthLayout>
        <h1>Link indisponível</h1>
        <p className={s.sub}>{loadError}</p>
        <a className={s.link} href="/">Ir para o login</a>
      </AuthLayout>
    );
  }
  if (!info) return <AuthLayout><p className={s.sub}>Carregando…</p></AuthLayout>;

  const first = info.name.split(/\s+/)[0];
  return (
    <AuthLayout>
      <h1>{info.kind === "invite" ? `Boas-vindas, ${first}!` : `Nova senha, ${first}`}</h1>
      <p className={s.sub}>{info.kind === "invite" ? "Crie sua senha para entrar." : info.kind === "password" ? "Escolha a sua nova senha." : "Crie uma senha nova para voltar a entrar."}</p>
      <form className="stack" onSubmit={submit} noValidate>
        <input type="email" autoComplete="username" value={info.email} readOnly hidden />
        <FloatingInput id="email-ro" label="E-mail" value={info.email} readOnly disabled />
        <FloatingInput id="next" type="password" label="Nova senha (mín. 8 caracteres)" autoComplete="new-password" autoFocus
          value={next} error={errors.next} onChange={(e) => { setNext(e.target.value); setErrors({}); }} />
        <FloatingInput id="confirm" type="password" label="Confirmar senha" autoComplete="new-password"
          value={confirm} error={errors.confirm ?? errors.form} onChange={(e) => { setConfirm(e.target.value); setErrors({}); }} />
        <Button type="submit" block loading={loading} className={s.submit}>{info.kind === "password" ? "Salvar nova senha" : "Criar senha e entrar"}</Button>
      </form>
    </AuthLayout>
  );
}

/** Confirmação do novo e-mail (link enviado ao endereço novo). Funciona com ou sem sessão. */
export function ConfirmEmailPage({ token }: { token: string }) {
  const [state, setState] = useState<{ email?: string; error?: string } | null>(null);
  useEffect(() => {
    api<{ email: string }>(`/api/auth/email/${encodeURIComponent(token)}`, { method: "POST" })
      .then((r) => setState({ email: r.email }))
      .catch((e) => setState({ error: errorMessage(e) }));
  }, [token]);

  if (!state) return <AuthLayout><p className={s.sub}>Confirmando…</p></AuthLayout>;
  return (
    <AuthLayout>
      <h1>{state.email ? "E-mail confirmado" : "Link indisponível"}</h1>
      <p className={s.sub}>{state.email ? <>A partir de agora você entra com <strong>{state.email}</strong>.</> : state.error}</p>
      <a className={buttonClass({ block: true })} href={state.email ? "/perfil" : "/"}>Ir para o painel</a>
    </AuthLayout>
  );
}
