import { useState } from "react";
import { CHOICE_TYPES, type Question, QUESTION_TYPE_LABELS, type QuestionType } from "../../../shared/types";
import { IconButton } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Field, Input, Select, Switch, Textarea } from "../../ui/Field";
import s from "./Forms.module.css";

export type QuestionAction = "up" | "down" | "duplicate" | "delete";

export const blankQuestion = (type: QuestionType = "short_text"): Question => ({
  id: crypto.randomUUID(),
  type,
  label: "",
  help: "",
  required: false,
  config: CHOICE_TYPES.includes(type) ? { choices: ["Opção 1"] } : type === "images" ? { max_files: 5 } : {},
});

interface Props {
  question: Question;
  index: number;
  total: number;
  error?: string;
  onChange: (q: Question) => void;
  onAction: (a: QuestionAction) => void;
}

export function QuestionEditor({ question: q, index, total, error, onChange, onAction }: Props) {
  // Mantém o texto cru das opções para não "comer" a linha em branco enquanto o usuário digita
  const [choicesText, setChoicesText] = useState((q.config.choices ?? []).join("\n"));
  const hasChoices = CHOICE_TYPES.includes(q.type);
  const n = index + 1;

  function changeType(type: QuestionType) {
    const fresh = blankQuestion(type);
    const keepChoices = CHOICE_TYPES.includes(type) && q.config.choices?.length;
    const config = keepChoices ? { choices: q.config.choices } : fresh.config;
    if (!keepChoices) setChoicesText((config.choices ?? []).join("\n"));
    onChange({ ...q, type, config });
  }

  return (
    <Card as="li" data-qid={q.id}>
      <div className={s.qHead}>
        <span className={s.qNum}>Pergunta {n}</span>
        <span className="spacer" />
        <label className="sr-only" htmlFor={`qt-${q.id}`}>Tipo da pergunta {n}</label>
        <Select id={`qt-${q.id}`} compact className={s.qType} value={q.type} onChange={(e) => changeType(e.target.value as QuestionType)}>
          {Object.entries(QUESTION_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
      </div>
      <div className={s.qBody}>
        <Field label="Pergunta" error={error}>
          {(f) => (
            <Input
              id={f.id}
              data-label
              aria-describedby={f.describedBy}
              aria-invalid={f.invalid || undefined}
              maxLength={300}
              value={q.label}
              placeholder="Ex.: Qual é o objetivo do projeto?"
              onChange={(e) => onChange({ ...q, label: e.target.value })}
            />
          )}
        </Field>
        <Field label="Texto de ajuda" optional>
          {(f) => <Input id={f.id} compact maxLength={600} value={q.help} onChange={(e) => onChange({ ...q, help: e.target.value })} />}
        </Field>
        {hasChoices && (
          <Field label="Opções" help="Uma opção por linha.">
            {(f) => (
              <Textarea
                id={f.id}
                aria-describedby={f.describedBy}
                rows={4}
                value={choicesText}
                onChange={(e) => {
                  setChoicesText(e.target.value);
                  onChange({ ...q, config: { choices: e.target.value.split("\n").map((c) => c.trim()).filter(Boolean) } });
                }}
              />
            )}
          </Field>
        )}
        {q.type === "images" && (
          <Field label="Máximo de imagens">
            {(f) => (
              <Input
                id={f.id}
                compact
                className={s.maxFiles}
                type="number"
                inputMode="numeric"
                min={1}
                max={20}
                value={q.config.max_files ?? 5}
                onChange={(e) => onChange({ ...q, config: { max_files: Number(e.target.value) || 1 } })}
              />
            )}
          </Field>
        )}
      </div>
      <div className={s.qFoot}>
        <Switch label={<span className="small">Obrigatória</span>} checked={q.required} onChange={(e) => onChange({ ...q, required: e.target.checked })} />
        <span className="spacer" />
        <IconButton icon="up" label={`Mover pergunta ${n} para cima`} data-act="up" disabled={index === 0} onClick={() => onAction("up")} />
        <IconButton icon="down" label={`Mover pergunta ${n} para baixo`} data-act="down" disabled={index === total - 1} onClick={() => onAction("down")} />
        <IconButton icon="duplicate" label={`Duplicar pergunta ${n}`} data-act="duplicate" onClick={() => onAction("duplicate")} />
        <IconButton icon="trash" label={`Excluir pergunta ${n}`} data-act="delete" onClick={() => onAction("delete")} />
      </div>
    </Card>
  );
}
