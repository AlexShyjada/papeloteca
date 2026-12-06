import { forwardRef, type HTMLAttributes } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ColumnColor, SubmissionSummary } from "../../../shared/types";
import { fmtDateTime, relTime } from "../../lib/format";
import { colorVar } from "../../ui/Chip";
import { Icon } from "../../ui/Icon";
import s from "./Board.module.css";

type ViewProps = HTMLAttributes<HTMLDivElement> & { sub: SubmissionSummary; color: ColumnColor; overlay?: boolean };

export const CardView = forwardRef<HTMLDivElement, ViewProps>(function CardView({ sub, color, overlay, className, ...rest }, ref) {
  return (
    <div ref={ref} className={[s.card, overlay && s.overlay, className].filter(Boolean).join(" ")} style={colorVar(color)} {...rest}>
      <span className={s.bar} aria-hidden="true" />
      <div className={s.cardForm}>{sub.form_title}</div>
      <div className={s.cardTitle}>{sub.title}</div>
      <div className={s.cardClient}>{sub.client_name}</div>
      <div className={s.meta}>
        <span title={fmtDateTime(sub.created_at)}><Icon name="calendar" size={14} />{relTime(sub.created_at)}</span>
        {sub.image_count > 0 && <span><Icon name="image" size={14} />{sub.image_count}<span className="sr-only"> imagens</span></span>}
        {sub.notes && <span><Icon name="edit" size={14} />Nota</span>}
      </div>
    </div>
  );
});

interface SortableProps {
  sub: SubmissionSummary;
  color: ColumnColor;
  columnName: string;
  disabled?: boolean;
  onOpen: (id: string) => void;
}

export function SortableCard({ sub, color, columnName, disabled, onOpen }: SortableProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: sub.id,
    disabled,
    attributes: { roleDescription: "pedido arrastável" },
  });
  return (
    <li
      ref={setNodeRef}
      className={isDragging ? s.placeholder : undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <CardView
        sub={sub}
        color={color}
        {...attributes}
        {...listeners}
        data-sub-id={sub.id}
        aria-label={`${sub.title}, ${sub.client_name}. Etapa ${columnName}.`}
        onClick={() => onOpen(sub.id)}
        onKeyDown={(e) => {
          // Enter abre os detalhes; Espaço é tratado pelo dnd-kit (levantar/soltar)
          if (e.key === "Enter") { e.preventDefault(); onOpen(sub.id); return; }
          listeners?.onKeyDown?.(e);
        }}
      />
    </li>
  );
}
