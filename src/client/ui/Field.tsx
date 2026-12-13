import { type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, forwardRef, useId, useState } from "react";
import { Icon } from "./Icon";
import s from "./Field.module.css";

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

export interface FieldIds {
  id: string;
  describedBy?: string;
  invalid: boolean;
}

interface FieldProps {
  label: ReactNode;
  help?: ReactNode;
  error?: string;
  required?: boolean;
  optional?: boolean;
  /** "fieldset" para grupos (radios/checkboxes), "div" quando o controle não é um único input. */
  as?: "label" | "fieldset" | "div";
  className?: string;
  children: (ids: FieldIds) => ReactNode;
}

/** Campo com rótulo, ajuda e erro ligados por aria-describedby. */
export function Field({ label, help, error, required, optional, as = "label", className, children }: FieldProps) {
  const id = useId();
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(" ") || undefined;
  const labelContent = (
    <>
      {label}
      {required && <span className={s.req} aria-hidden="true">*</span>}
      {optional && <span className={s.optional}> (opcional)</span>}
    </>
  );
  const body = (
    <>
      {help && <p className={s.help} id={helpId}>{help}</p>}
      {children({ id, describedBy, invalid: !!error })}
      {error && (
        <p className={s.error} id={errorId}>
          <Icon name="alert" size={16} />
          <span>{error}</span>
        </p>
      )}
    </>
  );
  if (as === "fieldset") {
    return (
      <fieldset className={cx(s.field, className)} aria-describedby={describedBy}>
        <legend className={s.label}>{labelContent}</legend>
        {body}
      </fieldset>
    );
  }
  if (as === "div") {
    return (
      <div className={cx(s.field, className)} role="group" aria-labelledby={`${id}-label`}>
        <span className={s.label} id={`${id}-label`}>{labelContent}</span>
        {body}
      </div>
    );
  }
  return (
    <div className={cx(s.field, className)}>
      <label className={s.label} htmlFor={id}>{labelContent}</label>
      {body}
    </div>
  );
}

type Compact = { compact?: boolean };

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & Compact>(function Input({ compact, className, ...p }, ref) {
  return <input ref={ref} className={cx(s.control, compact && s.compact, className)} {...p} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cx(s.control, s.textarea, className)} {...p} />;
});

export function Select({ compact, className, ...p }: SelectHTMLAttributes<HTMLSelectElement> & Compact) {
  return <select className={cx(s.control, s.select, compact && s.compact, className)} {...p} />;
}

type FloatingProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  /** Texto de ajuda sempre visível abaixo do campo (ex.: regra da senha). */
  help?: string;
  /** Em campos de senha: botão para mostrar/ocultar o que foi digitado. */
  reveal?: boolean;
};

/** Campo com rótulo flutuante (estilo Airbnb). */
export const FloatingInput = forwardRef<HTMLInputElement, FloatingProps>(function FloatingInput({ label, error, help, reveal, required, id: idProp, type, ...p }, ref) {
  const auto = useId();
  const id = idProp ?? auto;
  const [shown, setShown] = useState(false);
  const describedBy = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div>
      <div className={cx(s.float, reveal && s.hasReveal)}>
        <input
          ref={ref}
          id={id}
          className={s.control}
          placeholder=" "
          type={reveal && shown ? "text" : type}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...p}
        />
        <label className={s.floatLabel} htmlFor={id}>{label}{required ? " *" : ""}</label>
        {reveal && (
          <button type="button" className={s.reveal} aria-pressed={shown} aria-controls={id} onClick={() => setShown((v) => !v)}
            aria-label={shown ? "Ocultar senha" : "Mostrar senha"} title={shown ? "Ocultar senha" : "Mostrar senha"}>
            <Icon name={shown ? "eyeOff" : "eye"} size={20} />
          </button>
        )}
      </div>
      {help && <p className={s.floatHelp} id={`${id}-help`}>{help}</p>}
      {error && (
        <p className={s.error} id={`${id}-error`}>
          <Icon name="alert" size={16} />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
});

export function Choice({ label, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className={s.choice}>
      <input {...p} />
      {label}
    </label>
  );
}

export const choicesClass = s.choices;

export function Switch({ label, className, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: ReactNode }) {
  return (
    <label className={cx(s.switch, className)}>
      <input type="checkbox" role="switch" {...p} />
      <span className={s.track} aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}

/**
 * Foco no primeiro campo com erro, depois que o React desenha os erros
 * (logo após setErrors o campo ainda não tem aria-invalid).
 */
export function focusFirstInvalid(root: ParentNode | null | undefined) {
  requestAnimationFrame(() => root?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
}
