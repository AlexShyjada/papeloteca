import { Icon } from "../../ui/Icon";
import s from "./Forms.module.css";

/** Grade de miniaturas do banco de imagens (grupo de rádios acessível). */
export function ImagePicker({ label, help, name, options, value, src, onChange, wide }: {
  label: string;
  help?: string;
  name: string;
  options: readonly { id: string; label: string }[];
  value: string;
  src: (id: string) => string;
  onChange: (id: string) => void;
  wide?: boolean;
}) {
  return (
    <fieldset className={s.imagePicker}>
      <legend className={s.legend}>{label}</legend>
      {help && <p className={s.tip} style={{ marginTop: 0, marginBottom: "var(--s-2)" }}>{help}</p>}
      <div className={wide ? `${s.imageGrid} ${s.imageGridTall}` : s.imageGrid}>
        {options.map((o) => (
          <label key={o.id} className={s.imageOption} title={o.label}>
            <input type="radio" name={name} value={o.id} checked={value === o.id} onChange={() => onChange(o.id)} aria-label={o.label} />
            <img src={src(o.id)} alt="" loading="lazy" />
            <span className={s.imageCheck} aria-hidden="true"><Icon name="check" size={14} /></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
