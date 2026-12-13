import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { InviteInfo, User } from "../../shared/types";
import { api, errorMessage } from "../lib/api";
import { Button, buttonClass } from "../ui/Button";
import { FloatingInput, focusFirstInvalid } from "../ui/Field";
import { Logo } from "../ui/Logo";
import { Icon } from "../ui/Icon";
import s from "./LoginPage.module.css";

/** Regra de senha nova (igual à do servidor). */
export const MIN_PASSWORD = 10;
export const PASSWORD_RULE = "Pelo menos 10 caracteres. Uma frase fácil de lembrar funciona bem.";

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
          ref={passRef} id="password" type="password" label="Senha" reveal autoComplete="current-password"
          value={password} error={errors.password ?? errors.form} onChange={(e) => { setPassword(e.target.value); setErrors({}); }}
        />
        <Button type="submit" block loading={loading} className={s.submit}>Entrar</Button>
      </form>
      <a className={s.link} href="/esqueci-senha">Esqueci minha senha</a>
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
    if (next.length < MIN_PASSWORD) errs.next = `Use pelo menos ${MIN_PASSWORD} caracteres.`;
    else if (next === current) errs.next = "Escolha uma senha diferente da temporária.";
    if (!errs.next && confirm !== next) errs.confirm = "As senhas não são iguais.";
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstInvalid(form);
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
        <FloatingInput id="next" type="password" label="Nova senha" help={PASSWORD_RULE} reveal autoComplete="new-password" autoFocus={!!currentPassword}
          value={next} error={errors.next ?? (currentPassword ? errors.current : undefined)} onChange={(e) => { setNext(e.target.value); setErrors({}); }} />
        <FloatingInput id="confirm" type="password" label="Confirmar nova senha" reveal autoComplete="new-password"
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
    if (next.length < MIN_PASSWORD) errs.next = `Use pelo menos ${MIN_PASSWORD} caracteres.`;
    else if (confirm !== next) errs.confirm = "As senhas não são iguais.";
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstInvalid(form);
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
        <FloatingInput id="next" type="password" label="Nova senha" help={PASSWORD_RULE} reveal autoComplete="new-password" autoFocus
          value={next} error={errors.next} onChange={(e) => { setNext(e.target.value); setErrors({}); }} />
        <FloatingInput id="confirm" type="password" label="Confirmar senha" reveal autoComplete="new-password"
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

/** "Esqueci minha senha": pede o e-mail e responde sempre igual (não revela quem tem conta). */
export function ForgotPasswordPage() {
  const [email, setEmail] = useState(() => new URLSearchParams(location.search).get("email") ?? "");
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (sent) doneRef.current?.focus(); }, [sent]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) { setError("Digite um e-mail válido."); return ref.current?.focus(); }
    setLoading(true);
    try {
      const r = await api<{ message: string }>("/api/auth/password-reset/forgot", { method: "POST", body: { email: email.trim() } });
      setSent(r.message);
    } catch (ex) {
      setError(errorMessage(ex));
      ref.current?.focus();
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <AuthLayout>
        <span className={s.doneIcon} aria-hidden="true"><Icon name="mail" size={28} /></span>
        <h1 ref={doneRef} tabIndex={-1}>Confira seu e-mail</h1>
        <p className={s.sub} role="status">{sent}</p>
        <p className={s.hint}>Não chegou? Veja a caixa de spam ou peça de novo em alguns minutos.</p>
        <a className={buttonClass({ block: true, variant: "outline" })} href="/">Voltar para o login</a>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <h1>Esqueceu a senha?</h1>
      <p className={s.sub}>Digite o e-mail da sua conta. Vamos enviar um link para você criar uma senha nova.</p>
      <form className="stack" onSubmit={submit} noValidate>
        <FloatingInput ref={ref} id="email" type="email" label="E-mail" autoComplete="username" inputMode="email" autoFocus
          value={email} error={error} onChange={(e) => { setEmail(e.target.value); setError(""); }} />
        <Button type="submit" block loading={loading} className={s.submit}>Enviar link</Button>
      </form>
      <a className={s.link} href="/">Voltar para o login</a>
    </AuthLayout>
  );
}

/** Link do e-mail: /redefinir-senha#token=… (o token fica no fragmento e sai da barra de endereço ao abrir). */
export function ResetPasswordPage({ onDone }: { onDone: (user: User) => void }) {
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get("token") ?? "");
  const [state, setState] = useState<{ email?: string; gone?: string } | null>(null);
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ next?: string; confirm?: string; form?: string }>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    history.replaceState(null, "", "/redefinir-senha"); // tira o token da barra de endereço e do histórico
    if (!token) return setState({ gone: "Este link está incompleto. Peça outro para criar a sua senha nova." });
    api<{ email: string }>("/api/auth/password-reset/check", { method: "POST", body: { token } })
      .then((r) => setState({ email: r.email }))
      .catch((e) => setState({ gone: errorMessage(e) }));
  }, [token]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const errs: typeof errors = {};
    if (next.length < MIN_PASSWORD) errs.next = `Use pelo menos ${MIN_PASSWORD} caracteres.`;
    else if (confirm !== next) errs.confirm = "As senhas não são iguais.";
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstInvalid(form);
    setLoading(true);
    try {
      const r = await api<{ user: User }>("/api/auth/password-reset/reset", { method: "POST", body: { token, password: next } });
      sessionStorage.setItem("papeloteca:aviso", "Senha alterada");
      history.replaceState(null, "", "/");
      onDone(r.user);
    } catch (ex) {
      const msg = errorMessage(ex);
      if (/expirou|usado/i.test(msg)) setState({ gone: msg });
      else { setErrors({ next: msg }); form.querySelector<HTMLInputElement>("#next")?.focus(); }
      setLoading(false);
    }
  }

  if (!state) return <AuthLayout><p className={s.sub} role="status">Conferindo o link…</p></AuthLayout>;
  if (state.gone) {
    return (
      <AuthLayout>
        <h1>Link indisponível</h1>
        <p className={s.sub}>{state.gone}</p>
        <a className={buttonClass({ block: true })} href="/esqueci-senha">Pedir outro link</a>
        <a className={s.link} href="/">Voltar para o login</a>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout>
      <h1>Crie uma senha nova</h1>
      <p className={s.sub}>Para a conta <strong>{state.email}</strong>. Depois disso, os outros aparelhos conectados saem da conta.</p>
      <form className="stack" onSubmit={submit} noValidate>
        <input type="email" autoComplete="username" value={state.email} readOnly hidden />
        <FloatingInput id="next" type="password" label="Nova senha" help={PASSWORD_RULE} reveal autoComplete="new-password" autoFocus
          value={next} error={errors.next} onChange={(e) => { setNext(e.target.value); setErrors({}); }} />
        <FloatingInput id="confirm" type="password" label="Confirmar nova senha" reveal autoComplete="new-password"
          value={confirm} error={errors.confirm} onChange={(e) => { setConfirm(e.target.value); setErrors({}); }} />
        <Button type="submit" block loading={loading} className={s.submit}>Salvar nova senha</Button>
      </form>
    </AuthLayout>
  );
}
