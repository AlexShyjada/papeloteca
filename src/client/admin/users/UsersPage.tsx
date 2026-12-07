import { type FormEvent, useState } from "react";
import { type InviteResult, type User, type UserRole, USER_ROLE_LABELS } from "../../../shared/types";
import { errorMessage } from "../../lib/api";
import { Button, buttonClass, IconButton, TopAction } from "../../ui/Button";
import { Badge } from "../../ui/Chip";
import { useConfirm } from "../../ui/Confirm";
import { ErrorState, Skeleton } from "../../ui/Feedback";
import { Choice, choicesClass, Field, Input } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { PageHeader } from "../Shell";
import { useCreateUser, useDeleteUser, useMe, useResetPassword, useUpdateUser, useUsers } from "../queries";
import s from "./Users.module.css";

type Editing = { user: User | null } | null;

export function UsersPage() {
  const users = useUsers();
  const me = useMe();
  const reset = useResetPassword();
  const del = useDeleteUser();
  const confirm = useConfirm();
  const toast = useToast();
  const [editing, setEditing] = useState<Editing>(null);
  const [issued, setIssued] = useState<InviteResult | null>(null);

  async function resetPassword(u: User) {
    const ok = await confirm({
      title: "Resetar senha?",
      message: `A senha atual de ${u.name} deixa de valer e a pessoa sai de todos os aparelhos. Ela recebe um link para criar uma senha nova.`,
      confirmLabel: "Resetar senha",
    });
    if (ok) reset.mutate({ id: u.id, kind: "reset" }, { onSuccess: setIssued, onError: (e) => toast(errorMessage(e), { type: "error" }) });
  }

  const resend = (u: User) => reset.mutate({ id: u.id, kind: "resend" }, { onSuccess: setIssued, onError: (e) => toast(errorMessage(e), { type: "error" }) });

  async function remove(u: User) {
    const ok = await confirm({ title: "Remover usuário?", message: `${u.name} (${u.email}) perde o acesso ao painel.`, confirmLabel: "Remover usuário", danger: true });
    if (ok) del.mutate(u.id, { onSuccess: () => toast("Usuário removido"), onError: (e) => toast(errorMessage(e), { type: "error" }) });
  }

  const add = () => setEditing({ user: null });

  return (
    <div className={s.wrap}>
      <PageHeader title="Usuários" text="Quem pode acessar o painel. Cada pessoa recebe um link para criar a própria senha." action={<Button icon="plus" onClick={add}>Novo usuário</Button>} />
      {users.isPending ? (
        <Skeleton style={{ height: 240 }} />
      ) : users.isError ? (
        <ErrorState error={users.error} onRetry={() => users.refetch()} />
      ) : (
        <ul className={s.list}>
          <li className={s.head} aria-hidden="true"><span>Usuário</span><span>Papel e acesso</span><span /></li>
          {users.data.map((u) => {
            const self = u.id === me.id;
            return (
              <li key={u.id} className={s.item}>
                <span className={s.avatar} aria-hidden="true">{initials(u.name)}</span>
                <div className={s.grow}>
                  <div className={s.name}>{u.name}{self && <span className="muted"> (você)</span>}</div>
                  <div className={s.email}>{u.email}</div>
                </div>
                <div className={s.tags}>
                    <Badge tone={u.role === "admin" ? "success" : "off"}>{USER_ROLE_LABELS[u.role]}</Badge>
                    {u.must_change_password && !self && (
                      <button type="button" className={s.pendingBtn} onClick={() => resend(u)} title="Gerar e enviar um link novo">
                        <Icon name="mail" size={14} />Convite pendente · reenviar
                      </button>
                    )}
                    {!u.must_change_password && <span className={s.active}><Icon name="check" size={14} />Acesso ativo</span>}
                </div>
                <div className={s.actions}>
                  <IconButton icon="edit" label={`Editar ${u.name}`} onClick={() => setEditing({ user: u })} />
                  {!self && <IconButton icon="lock" label={`Resetar senha de ${u.name}`} onClick={() => resetPassword(u)} />}
                  {!self && <IconButton icon="trash" label={`Remover ${u.name}`} onClick={() => remove(u)} />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <TopAction icon="plus" label="Novo usuário" onClick={add} />
      {editing && <UserSheet user={editing.user} isSelf={editing.user?.id === me.id} onClose={() => setEditing(null)} onCreated={setIssued} />}
      {issued && <InviteSheet result={issued} onClose={() => setIssued(null)} />}
    </div>
  );
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

function UserSheet({ user, isSelf, onClose, onCreated }: { user: User | null; isSelf: boolean; onClose: () => void; onCreated: (r: InviteResult) => void }) {
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [role, setRole] = useState<UserRole>(user?.role ?? "member");
  const [errors, setErrors] = useState<{ name?: string; email?: string; form?: string }>({});
  const create = useCreateUser();
  const update = useUpdateUser();
  const toast = useToast();
  const formId = "user-form";

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dialog = e.currentTarget.closest("dialog");
    const errs: typeof errors = {};
    if (!name.trim()) errs.name = "Digite o nome.";
    if (!user && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) errs.email = "Digite um e-mail válido.";
    setErrors(errs);
    if (Object.keys(errs).length) return dialog?.querySelector<HTMLInputElement>("[aria-invalid=true]")?.focus();
    const fail = (ex: Error) => {
      const msg = errorMessage(ex);
      setErrors(/e-mail/i.test(msg) ? { email: msg } : { form: msg });
    };
    if (user) {
      update.mutate({ id: user.id, name: name.trim(), role }, { onSuccess: () => { dialog?.close(); toast("Usuário atualizado"); }, onError: fail });
    } else {
      create.mutate({ name: name.trim(), email: email.trim(), role }, { onSuccess: (r) => { dialog?.close(); onCreated(r); }, onError: fail });
    }
  }

  return (
    <Sheet
      variant="sheet"
      title={user ? "Editar usuário" : "Novo usuário"}
      onClose={onClose}
      footer={
        <>
          <Button variant="link" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancelar</Button>
          <Button variant="dark" type="submit" form={formId} loading={create.isPending || update.isPending}>{user ? "Salvar" : "Criar usuário"}</Button>
        </>
      }
    >
      <form id={formId} className="stack" onSubmit={submit} noValidate>
        <Field label="Nome" error={errors.name}>
          {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid || undefined} autoFocus maxLength={80} autoComplete="off"
            value={name} onChange={(e) => { setName(e.target.value); setErrors({}); }} />}
        </Field>
        <Field label="E-mail" help={user ? "O e-mail é o login e não pode ser alterado." : "Será usado para entrar no painel."} error={errors.email}>
          {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid || undefined} type="email" inputMode="email" autoComplete="off"
            value={email} disabled={!!user} onChange={(e) => { setEmail(e.target.value); setErrors({}); }} />}
        </Field>
        <Field label="Papel" as="fieldset" help={isSelf ? "Você não pode mudar o seu próprio papel." : undefined}>
          {() => (
            <div className={choicesClass}>
              <Choice type="radio" name="role" checked={role === "member"} disabled={isSelf} onChange={() => setRole("member")}
                label={<span><strong>Membro</strong><br /><span className="muted small">Usa o quadro, os formulários e as etapas.</span></span>} />
              <Choice type="radio" name="role" checked={role === "admin"} disabled={isSelf} onChange={() => setRole("admin")}
                label={<span><strong>Administrador</strong><br /><span className="muted small">Também cria usuários e reseta senhas.</span></span>} />
            </div>
          )}
        </Field>
        {errors.form && <p className={s.formError} role="alert"><Icon name="alert" size={16} />{errors.form}</p>}
      </form>
    </Sheet>
  );
}

/** Link de convite/redefinição: enviado por e-mail (se configurado) e sempre disponível para copiar. */
function InviteSheet({ result, onClose }: { result: InviteResult; onClose: () => void }) {
  const toast = useToast();
  const { user, link, emailed } = result;
  const first = user.name.split(/\s+/)[0];
  const message = `Oi, ${first}! Aqui está o seu acesso ao painel da Papeloteca ♥ Crie sua senha neste link (vale por 7 dias): ${link}`;
  const copy = async (text: string, msg: string) => {
    try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast("Não foi possível copiar. Selecione e copie manualmente.", { type: "error" }); }
  };

  return (
    <Sheet
      variant="sheet"
      title={emailed ? "Convite enviado" : "Link de acesso"}
      onClose={onClose}
      footer={
        <>
          <Button variant="link" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Concluir</Button>
          <a className={buttonClass({ variant: "dark" })} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener">
            <Icon name="whatsapp" size={18} />Enviar pelo WhatsApp
          </a>
        </>
      }
    >
      <div className="stack">
        {emailed ? (
          <p className={s.sent}><Icon name="check" size={18} /><span>Enviamos um e-mail para <strong>{user.email}</strong> com o link para criar a senha.</span></p>
        ) : (
          <p className={s.notSent}><Icon name="alert" size={18} /><span>O envio de e-mails ainda não está configurado. Copie o link e mande para <strong>{user.name}</strong>.</span></p>
        )}
        <div className={s.secret}>
          <code className={s.link} aria-label="Link de acesso">{link}</code>
          <IconButton icon="copy" label="Copiar link" onClick={() => copy(link, "Link copiado")} />
        </div>
        <p className="muted small">O link vale por 7 dias e só pode ser usado uma vez. Se expirar, é só reenviar.</p>
      </div>
    </Sheet>
  );
}
