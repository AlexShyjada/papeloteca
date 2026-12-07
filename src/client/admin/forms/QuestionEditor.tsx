import { useRef } from "react";
import { CHOICE_TYPES, type Question } from "../../../shared/types";
import { Button, IconButton } from "../../ui/Button";
import { Field, Input, Switch } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { withType } from "./questionTypes";
import { TypeSelect } from "./TypeSelect";
import s from "./Forms.module.css";

interface Props {
  question: Question;
  number: number;
  error?: string;
  onChange: (q: Question) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

/** Edita UMA pergunta: tipo (seletor visual), texto, ajuda, opções e obrigatoriedade. */
export function QuestionEditor({ question: q, number, error, onChange, onDuplicate, onDelete }: Props) {
  const hasChoices = CHOICE_TYPES.includes(q.type);

  return (
    <div className={s.panel}>
      <header className={s.panelHead}>
        <span className={s.panelEyebrow}>Pergunta {number}</span>
        <span className="spacer" />
        <IconButton icon="duplicate" label="Duplicar pergunta" onClick={onDuplicate} />
        <IconButton icon="trash" label="Excluir pergunta" onClick={onDelete} />
      </header>

      <div className="stack">
        <Field label="Pergunta" error={error}>
          {(f) => (
            <Input id={f.id} data-label aria-describedby={f.describedBy} aria-invalid={f.invalid || undefined} maxLength={300}
              value={q.label} placeholder="Ex.: Qual é o objetivo do projeto?" onChange={(e) => onChange({ ...q, label: e.target.value })} />
          )}
        </Field>
        <Field label="Texto de ajuda" optional help="Aparece abaixo da pergunta, em cinza.">
          {(f) => <Input id={f.id} aria-describedby={f.describedBy} maxLength={600} value={q.help} placeholder="Ex.: O que você espera alcançar?"
            onChange={(e) => onChange({ ...q, help: e.target.value })} />}
        </Field>

        <div className={s.typeField}>
          <span className={s.legend} aria-hidden="true">Tipo de resposta</span>
          <TypeSelect value={q.type} onChange={(t) => onChange(withType(q, t))} />
        </div>

        {hasChoices && <ChoicesEditor choices={q.config.choices ?? []} onChange={(choices) => onChange({ ...q, config: { choices } })} />}

        {q.type === "images" && (
          <Field label="Máximo de imagens" help="De 1 a 20 arquivos (JPG, PNG, WebP ou GIF, até 10 MB cada).">
            {(f) => (
              <Input id={f.id} aria-describedby={f.describedBy} compact className={s.maxFiles} type="number" inputMode="numeric" min={1} max={20}
                value={q.config.max_files ?? 5} onChange={(e) => onChange({ ...q, config: { max_files: Math.min(20, Math.max(1, Number(e.target.value) || 1)) } })} />
            )}
          </Field>
        )}

        <div className={s.requiredRow}>
          <Switch label="Resposta obrigatória" checked={q.required} onChange={(e) => onChange({ ...q, required: e.target.checked })} />
        </div>
      </div>
    </div>
  );
}

/** Uma caixa por opção. Enter cria a próxima; Backspace numa opção vazia apaga e volta para a anterior. */
function ChoicesEditor({ choices, onChange }: { choices: string[]; onChange: (c: string[]) => void }) {
  const listRef = useRef<HTMLOListElement>(null);
  const focusAt = (i: number) => requestAnimationFrame(() => listRef.current?.querySelectorAll("input")[i]?.focus());

  const set = (i: number, v: string) => onChange(choices.map((c, j) => (j === i ? v : c)));
  const add = (at = choices.length) => { onChange([...choices.slice(0, at), "", ...choices.slice(at)]); focusAt(at); };
  const remove = (i: number) => { onChange(choices.filter((_, j) => j !== i)); focusAt(Math.max(0, i - 1)); };

  return (
    <fieldset className={s.choices}>
      <legend className={s.legend}>Opções</legend>
      <ol ref={listRef} className={s.choiceList}>
        {choices.map((c, i) => (
          <li key={i} className={s.choiceItem}>
            <span className={s.choiceDot} aria-hidden="true" />
            <label className="sr-only" htmlFor={`choice-${i}`}>Opção {i + 1}</label>
            <input
              id={`choice-${i}`} className={s.choiceInput} value={c} maxLength={200} placeholder={`Opção ${i + 1}`}
              onChange={(e) => set(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); add(i + 1); }
                if (e.key === "Backspace" && !c && choices.length > 1) { e.preventDefault(); remove(i); }
              }}
            />
            <IconButton icon="close" label={`Remover opção ${i + 1}`} disabled={choices.length <= 1} onClick={() => remove(i)} />
          </li>
        ))}
      </ol>
      <Button variant="ghost" size="sm" icon="plus" onClick={() => add()}>Adicionar opção</Button>
      <p className={s.tip}>Dica: Enter cria a próxima opção.</p>
    </fieldset>
  );
}

/** Pré-visualização de uma pergunta como o cliente vê (sem interação). */
export function QuestionPreview({ question: q, number }: { question: Question; number: number }) {
  const choices = (q.config.choices ?? []).filter(Boolean);
  return (
    <div className={s.preview} aria-hidden="true">
      <p className={s.previewLabel}>
        <span className={s.previewNum}>{number}.</span> {q.label || <span className={s.placeholderText}>Sua pergunta aparece aqui</span>}
        {q.required && <span className={s.previewReq}> *</span>}
      </p>
      {q.help && <p className={s.previewHelp}>{q.help}</p>}
      <div className={s.previewControl}>
        {q.type === "long_text" && <div className={`${s.mock} ${s.mockArea}`} />}
        {(q.type === "single_choice" || q.type === "multiple_choice") && (
          <ul className={s.mockChoices}>
            {(choices.length ? choices : ["Opção 1"]).map((c, i) => (
              <li key={i}><span className={q.type === "single_choice" ? s.mockRadio : s.mockCheck} />{c}</li>
            ))}
          </ul>
        )}
        {q.type === "dropdown" && <div className={s.mock}><span>Selecione</span><Icon name="down" size={16} /></div>}
        {q.type === "date" && <div className={s.mock}><span>dd/mm/aaaa</span><Icon name="calendar" size={16} /></div>}
        {q.type === "images" && (
          <div className={`${s.mock} ${s.mockDrop}`}><Icon name="upload" size={20} /><span>Adicionar imagens (até {q.config.max_files ?? 5})</span></div>
        )}
        {["short_text", "number", "email", "phone", "url"].includes(q.type) && (
          <div className={s.mock}><span>{{ email: "nome@exemplo.com", phone: "(00) 00000-0000", url: "https://", number: "0" }[q.type as string] ?? "Resposta"}</span></div>
        )}
      </div>
    </div>
  );
}
