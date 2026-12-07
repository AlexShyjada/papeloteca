import { type FormEvent, useState } from "react";
import { api, errorMessage } from "../lib/api";
import { Button } from "../ui/Button";
import { Field, Input } from "../ui/Field";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";

type Errors = Partial<Record<"current" | "next" | "confirm", string>>;

/** Troca a senha do admin. A nova senha passa a valer no lugar da senha inicial (segredo ADMIN_PASSWORD). */
export function ChangePasswordSheet({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const formId = "change-password-form";

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dialog = e.currentTarget.closest("dialog");
    const errs: Errors = {};
    if (!current) errs.current = "Digite a senha atual.";
    if (next.length < 8) errs.next = "Use pelo menos 8 caracteres.";
    else if (next === current) errs.next = "A nova senha precisa ser diferente da atual.";
    if (!errs.next && confirm !== next) errs.confirm = "As senhas não são iguais.";
    setErrors(errs);
    if (Object.keys(errs).length) {
      dialog?.querySelector<HTMLInputElement>("[aria-invalid=true]")?.focus();
      return;
    }
    setSaving(true);
    try {
      await api("/api/auth/password", { method: "POST", body: { current, next } });
      dialog?.close();
      toast("Senha alterada. Os outros aparelhos precisarão entrar de novo.");
    } catch (ex) {
      const msg = errorMessage(ex);
      setErrors(/atual/i.test(msg) ? { current: msg } : { next: msg });
      setSaving(false);
    }
  }

  const field = (key: keyof Errors, label: string, value: string, set: (v: string) => void, autoComplete: string, help?: string) => (
    <Field label={label} help={help} error={errors[key]}>
      {(f) => (
        <Input
          id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid || undefined}
          type="password" autoComplete={autoComplete} value={value} autoFocus={key === "current"}
          onChange={(e) => { set(e.target.value); setErrors((x) => ({ ...x, [key]: undefined })); }}
        />
      )}
    </Field>
  );

  return (
    <Sheet
      variant="sheet"
      title="Alterar senha"
      onClose={onClose}
      footer={
        <>
          <Button variant="link" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancelar</Button>
          <Button variant="dark" type="submit" form={formId} loading={saving}>Salvar senha</Button>
        </>
      }
    >
      <form id={formId} className="stack" onSubmit={submit} noValidate>
        {/* campo oculto de usuário: ajuda gerenciadores de senha a salvar a credencial certa */}
        <input type="text" name="username" autoComplete="username" value="admin" readOnly hidden />
        {field("current", "Senha atual", current, setCurrent, "current-password")}
        {field("next", "Nova senha", next, setNext, "new-password", "Pelo menos 8 caracteres.")}
        {field("confirm", "Confirmar nova senha", confirm, setConfirm, "new-password")}
      </form>
    </Sheet>
  );
}
