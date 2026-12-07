import { forwardRef, type HTMLAttributes } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ColumnColor, SubmissionSummary } from "../../../shared/types";
import { fmtDateTime, relTime } from "../../lib/format";
import { colorVar } from "../../ui/Chip";
import { Icon } from "../../ui/Icon";
import s from "./Board.module.css";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

type ViewProps = HTMLAttributes<HTMLDivElement> & { sub: SubmissionSummary; color: ColumnColor; overlay?: boolean };

export const CardView = forwardRef<HTMLDivElement, ViewProps>(function CardView({ sub, color, overlay, className, ...rest }, ref) {
  return (
    <div ref={ref} className={[s.card, overlay && s.overlay, className].filter(Boolean).join(" ")} style={colorVar(color)} {...rest}>
      <div className={s.cardTitle}>{sub.title}</div>
      <div className={s.cardClient}>
        <span className={s.initials} aria-hidden="true">{initials(sub.client_name)}</span>
        <span className={s.clientName}>{sub.client_name}</span>
      </div>
      <div className={s.meta}>
        <span className={s.formTag}>{sub.form_title}</span>
        <span className={s.metaRight}>
          {sub.notes && <span title="Tem nota interna"><Icon name="edit" size={14} /><span className="sr-only">Tem nota</span></span>}
          {sub.image_count > 0 && <span><Icon name="image" size={14} />{sub.image_count}<span className="sr-only"> imagens</span></span>}
          <span title={`Recebido em ${fmtDateTime(sub.created_at)}`}>{relTime(sub.created_at)}</span>
        </span>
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
