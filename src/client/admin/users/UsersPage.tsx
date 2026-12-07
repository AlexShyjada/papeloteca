import { type FormEvent, useState } from "react";
import { type TemporaryPasswordResult, type User, type UserRole, USER_ROLE_LABELS } from "../../../shared/types";
import { errorMessage } from "../../lib/api";
import { Button, Fab, IconButton } from "../../ui/Button";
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
  const [issued, setIssued] = useState<TemporaryPasswordResult | null>(null);

  async function resetPassword(u: User) {
    const ok = await confirm({
      title: "Resetar senha?",
      message: `${u.name} será desconectado de todos os aparelhos e vai precisar entrar com uma senha temporária nova.`,
      confirmLabel: "Resetar senha",
    });
    if (ok) reset.mutate(u.id, { onSuccess: setIssued, onError: (e) => toast(errorMessage(e), { type: "error" }) });
  }

  async function remove(u: User) {
    const ok = await confirm({ title: "Remover usuário?", message: `${u.name} (${u.email}) perde o acesso ao painel.`, confirmLabel: "Remover usuário", danger: true });
    if (ok) del.mutate(u.id, { onSuccess: () => toast("Usuário removido"), onError: (e) => toast(errorMessage(e), { type: "error" }) });
  }

  const add = () => setEditing({ user: null });

  return (
    <div className={s.wrap}>
      <PageHeader title="Usuários" text="Quem pode acessar o painel. Senhas temporárias aparecem uma única vez." action={<Button icon="plus" onClick={add}>Novo usuário</Button>} />
      {users.isPending ? (
        <Skeleton style={{ height: 240 }} />
      ) : users.isError ? (
        <ErrorState error={users.error} onRetry={() => users.refetch()} />
      ) : (
        <ul className={s.list}>
          {users.data.map((u) => {
            const self = u.id === me.id;
            return (
              <li key={u.id} className={s.item}>
                <span className={s.avatar} aria-hidden="true">{initials(u.name)}</span>
                <div className={s.grow}>
                  <div className={s.name}>{u.name}{self && <span className="muted"> (você)</span>}</div>
                  <div className={s.email}>{u.email}</div>
                  <div className={s.tags}>
                    <Badge tone={u.role === "admin" ? "success" : "off"}>{USER_ROLE_LABELS[u.role]}</Badge>
                    {u.must_change_password && <span className={s.pending}><Icon name="alert" size={14} />Senha temporária</span>}
                  </div>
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
      <Fab icon="plus" onClick={add}>Novo usuário</Fab>
      {editing && <UserSheet user={editing.user} isSelf={editing.user?.id === me.id} onClose={() => setEditing(null)} onCreated={setIssued} />}
      {issued && <TemporaryPasswordSheet result={issued} onClose={() => setIssued(null)} />}
    </div>
  );
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

function UserSheet({ user, isSelf, onClose, onCreated }: { user: User | null; isSelf: boolean; onClose: () => void; onCreated: (r: TemporaryPasswordResult) => void }) {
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

/** Mostra a senha temporária uma única vez, com atalho para copiar o acesso completo. */
function TemporaryPasswordSheet({ result, onClose }: { result: TemporaryPasswordResult; onClose: () => void }) {
  const toast = useToast();
  const { user, temporary_password: pw } = result;
  const access = `Acesso ao painel Papeloteca\nEndereço: ${location.origin}\nE-mail: ${user.email}\nSenha temporária: ${pw}\nNo primeiro acesso você vai criar a sua própria senha.`;
  const copy = async (text: string, msg: string) => {
    try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast("Não foi possível copiar. Selecione e copie manualmente.", { type: "error" }); }
  };

  return (
    <Sheet
      variant="sheet"
      title="Senha temporária"
      onClose={onClose}
      footer={
        <>
          <Button variant="link" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Concluir</Button>
          <Button variant="dark" icon="copy" onClick={() => copy(access, "Acesso copiado")}>Copiar acesso</Button>
        </>
      }
    >
      <div className="stack">
        <p>Envie para <strong>{user.name}</strong> ({user.email}). No primeiro acesso, a pessoa vai criar a própria senha.</p>
        <div className={s.secret}>
          <code aria-label="Senha temporária">{pw}</code>
          <IconButton icon="copy" label="Copiar senha" onClick={() => copy(pw, "Senha copiada")} />
        </div>
        <p className="muted small">Por segurança, esta senha não será mostrada de novo. Se perder, é só resetar outra vez.</p>
      </div>
    </Sheet>
  );
}
