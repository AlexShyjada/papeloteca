import { useEffect, useMemo, useRef, useState } from "react";
import {
  type Announcements, type CollisionDetection, closestCorners, DndContext, type DragEndEvent, type DragOverEvent,
  DragOverlay, type DragStartEvent, KeyboardSensor, MouseSensor, pointerWithin, TouchSensor, useDroppable, useSensor, useSensors,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { Column, SubmissionSummary } from "../../../shared/types";
import { colorVar, Dot } from "../../ui/Chip";
import { CardView, SortableCard } from "./KanbanCard";
import s from "./Board.module.css";

type Items = Record<string, string[]>;

interface Props {
  columns: Column[];
  submissions: SubmissionSummary[];
  visible: Record<string, SubmissionSummary[]>;
  filtering: boolean;
  onOpen: (id: string) => void;
  onMove: (id: string, columnId: string, index: number) => void;
}

// Colisão: primeiro onde o ponteiro está (bom para colunas vazias), senão o canto mais próximo (teclado)
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : closestCorners(args);
};

export function Kanban({ columns, submissions, visible, filtering, onOpen, onMove }: Props) {
  const boardRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const [activeCol, setActiveCol] = useState<string | undefined>(columns[0]?.id);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [dragItems, setDragItems] = useState<Items | null>(null);
  const justDragged = useRef(false);
  const keyboardDrag = useRef(false);

  const baseItems = useMemo<Items>(
    () => Object.fromEntries(columns.map((c) => [c.id, (visible[c.id] ?? []).map((x) => x.id)])),
    [columns, visible]
  );
  const items = dragItems ?? baseItems;
  const byId = useMemo(() => new Map(submissions.map((x) => [x.id, x])), [submissions]);
  const colById = useMemo(() => new Map(columns.map((c) => [c.id, c])), [columns]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Toque longo levanta o card (gesto do Android); deslizar rápido continua rolando o quadro
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    })
  );

  const findContainer = (id: string, from: Items = items) => (id in from ? id : Object.keys(from).find((k) => from[k].includes(id)));

  // Aba ativa acompanha a coluna visível (celular)
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((en) => en.isIntersecting && setActiveCol((en.target as HTMLElement).dataset.col)),
      { root: board, threshold: 0.6 }
    );
    board.querySelectorAll("[data-col]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [columns]);

  useEffect(() => {
    tabsRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [activeCol]);

  const label = (id: string) => byId.get(id)?.title ?? colById.get(id)?.name ?? "";
  const where = (id?: string | number) => {
    if (id == null) return "";
    const col = findContainer(String(id));
    if (!col) return "";
    return `etapa ${colById.get(col)?.name}, posição ${items[col].indexOf(String(id)) + 1 || items[col].length} de ${items[col].length}`;
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Pedido ${label(String(active.id))} levantado. ${where(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `Pedido ${label(String(active.id))} movido para ${where(active.id)}.` : "Fora de uma etapa."),
    onDragEnd: ({ active, over }) => (over ? `Pedido ${label(String(active.id))} solto na ${where(active.id)}.` : "Movimento cancelado."),
    onDragCancel: ({ active }) => `Movimento cancelado. Pedido ${label(String(active.id))} voltou ao lugar.`,
  };

  function onDragStart({ active, activatorEvent }: DragStartEvent) {
    keyboardDrag.current = activatorEvent instanceof KeyboardEvent;
    setActiveId(String(active.id));
    setDragItems(baseItems);
    navigator.vibrate?.(10); // retorno tátil no Android
  }

  function onDragOver({ active, over }: DragOverEvent) {
    if (!over) return;
    setDragItems((prev) => {
      const cur = prev ?? baseItems;
      const from = findContainer(String(active.id), cur);
      const to = findContainer(String(over.id), cur);
      if (!from || !to || from === to) return prev;
      const toList = [...cur[to]];
      const overIndex = toList.indexOf(String(over.id));
      toList.splice(overIndex >= 0 ? overIndex : toList.length, 0, String(active.id));
      return { ...cur, [from]: cur[from].filter((x) => x !== active.id), [to]: toList };
    });
  }

  function finish(id?: string, to?: string) {
    // No teclado, o card é remontado na nova etapa (após a atualização otimista):
    // devolve o foco a ele para o usuário continuar (Enter abre o detalhe)
    if (keyboardDrag.current && id) {
      const until = performance.now() + 1000;
      const tryFocus = () => {
        const el = document.querySelector<HTMLElement>(`[data-sub-id="${CSS.escape(id)}"]`);
        const inPlace = el && (!to || el.closest(`[data-col="${CSS.escape(to)}"]`));
        const lost = document.activeElement === document.body || !document.activeElement?.isConnected;
        if (inPlace && lost) return el.focus();
        if (inPlace && !lost) return;
        if (performance.now() < until) requestAnimationFrame(tryFocus);
      };
      requestAnimationFrame(tryFocus);
    }
    setActiveId(null);
    setDragItems(null);
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 150);
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    const id = String(active.id);
    const to = over ? findContainer(String(over.id)) : undefined;
    if (!to) return finish(id);
    let list = items[to];
    const oldIndex = list.indexOf(id);
    const overIndex = over && !(String(over.id) in items) ? list.indexOf(String(over.id)) : list.length - 1;
    if (oldIndex !== -1 && overIndex !== -1 && oldIndex !== overIndex) list = arrayMove(list, oldIndex, overIndex);

    // Converte a posição na lista visível (pode estar filtrada) para a posição na etapa completa
    const nextVisible = list[list.indexOf(id) + 1];
    const full = submissions.filter((x) => x.column_id === to && x.id !== id).sort((a, b) => a.position - b.position);
    let index = nextVisible ? full.findIndex((x) => x.id === nextVisible) : full.length;
    if (index < 0) index = full.length;

    const original = byId.get(id)!;
    const originalIndex = submissions
      .filter((x) => x.column_id === original.column_id && x.id !== id)
      .sort((a, b) => a.position - b.position)
      .findIndex((x) => x.position > original.position);
    const unchanged = original.column_id === to && index === (originalIndex < 0 ? full.length : originalIndex);
    finish(id, to);
    if (!unchanged) onMove(id, to, index);
  }

  const active = activeId ? byId.get(activeId) : null;

  return (
    <>
      {/* Abas M3: atalho para cada etapa no celular */}
      <div className={s.tabs} ref={tabsRef} role="navigation" aria-label="Ir para etapa">
        {columns.map((c) => (
          <button
            key={c.id}
            type="button"
            className={s.tab}
            aria-current={activeCol === c.id}
            onClick={() => boardRef.current?.querySelector(`[data-col="${c.id}"]`)?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" })}
          >
            {c.name}
            <span className={s.tabCount}>{items[c.id]?.length ?? 0}</span>
          </button>
        ))}
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={({ active }) => finish(String(active.id))}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              "Enter abre os detalhes. Para mover, pressione Espaço, use as setas para mudar de posição ou de etapa e Espaço de novo para soltar. Esc cancela. No celular, toque e segure para arrastar.",
          },
        }}
      >
        <div className={s.board} ref={boardRef} data-dragging={!!activeId} aria-label="Quadro de pedidos">
          {columns.map((c) => (
            <BoardColumn
              key={c.id}
              column={c}
              ids={items[c.id] ?? []}
              total={submissions.filter((x) => x.column_id === c.id).length}
              filtering={filtering}
              byId={byId}
              onOpen={(id) => !justDragged.current && onOpen(id)}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={{ duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" }}>
          {active ? <CardView sub={active} color={colById.get(findContainer(active.id) ?? active.column_id)?.color ?? "gray"} overlay /> : null}
        </DragOverlay>
      </DndContext>
    </>
  );
}

function BoardColumn({ column, ids, total, filtering, byId, onOpen }: {
  column: Column;
  ids: string[];
  total: number;
  filtering: boolean;
  byId: Map<string, SubmissionSummary>;
  onOpen: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const count = filtering ? `${ids.length} de ${total}` : String(total);
  const headingId = `col-${column.id}`;
  return (
    <section className={s.column} data-col={column.id} style={colorVar(column.color)} aria-labelledby={headingId}>
      <header className={s.columnHead}>
        <Dot color={column.color} />
        <h2 className={s.columnName} id={headingId}>{column.name}</h2>
        <span className={s.columnCount}>{count}<span className="sr-only"> pedidos</span></span>
      </header>
      <SortableContext id={column.id} items={ids} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className={s.list} data-over={isOver} role="list">
          {ids.length === 0 && <li className={s.empty}>{filtering ? "Nenhum resultado nesta etapa" : "Nenhum pedido nesta etapa"}</li>}
          {ids.map((id) => {
            const sub = byId.get(id);
            return sub ? <SortableCard key={id} sub={sub} color={column.color} columnName={column.name} onOpen={onOpen} /> : null;
          })}
        </ul>
      </SortableContext>
    </section>
  );
}
