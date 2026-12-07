import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Column, COLUMN_COLOR_LABELS, COLUMN_COLORS, type ColumnColor } from "../../../shared/types";
import { errorMessage } from "../../lib/api";
import { plural } from "../../lib/format";
import { Button } from "../../ui/Button";
import { colorVar, Dot } from "../../ui/Chip";
import { useConfirm } from "../../ui/Confirm";
import { Choice, choicesClass, Field } from "../../ui/Field";
import { Icon, type IconName } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useDeleteColumn, useReorderColumns, useSaveColumn } from "../queries";
import s from "./Board.module.css";

/**
 * Cabeçalho da etapa no próprio quadro (padrão Trello/Linear):
 * clique no nome para renomear; menu "⋯" para cor, posição e exclusão.
 */
export function ColumnHead({ column, columns, count, headingId }: { column: Column; columns: Column[]; count: string; headingId: string }) {
  const [renaming, setRenaming] = useState(false);
  const [menu, setMenu] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const save = useSaveColumn();
  const reorder = useReorderColumns();
  const del = useDeleteColumn();
  const toast = useToast();
  const confirm = useConfirm();
  const menuBtn = useRef<HTMLButtonElement>(null);
  const index = columns.findIndex((c) => c.id === column.id);
  const fail = (e: Error) => toast(errorMessage(e), { type: "error" });

  const rename = (name: string) => {
    setRenaming(false);
    const v = name.trim();
    if (v && v !== column.name) save.mutate({ id: column.id, name: v, color: column.color }, { onError: fail });
  };
  const recolor = (color: ColumnColor) => color !== column.color && save.mutate({ id: column.id, name: column.name, color }, { onError: fail });
  const move = (dir: -1 | 1) => {
    const ids = columns.map((c) => c.id);
    ids.splice(index, 1);
    ids.splice(index + dir, 0, column.id);
    reorder.mutate(ids, { onError: fail });
  };
  async function remove() {
    if (columns.length <= 1) return toast("O quadro precisa de pelo menos uma etapa.", { type: "error" });
    if (column.card_count) return setDeleting(true);
    const ok = await confirm({ title: "Excluir etapa?", message: `A etapa “${column.name}” será removida do quadro.`, confirmLabel: "Excluir etapa", danger: true });
    if (ok) del.mutate({ id: column.id }, { onSuccess: () => toast("Etapa excluída"), onError: fail });
  }

  return (
    <header className={s.columnHead}>
      <Dot color={column.color} />
      {renaming ? (
        <NameInput initial={column.name} label="Nome da etapa" onDone={rename} onCancel={() => setRenaming(false)} />
      ) : (
        <h2 className={s.columnName} id={headingId}>
          <button type="button" className={s.columnNameBtn} onClick={() => setRenaming(true)} title="Clique para renomear">
            {column.name}
          </button>
        </h2>
      )}
      {!renaming && <span className={s.columnCount}>{count}<span className="sr-only"> pedidos</span></span>}
      <button
        ref={menuBtn}
        type="button"
        className={s.columnMore}
        aria-label={`Opções da etapa ${column.name}`}
        aria-haspopup="menu"
        aria-expanded={menu}
        onClick={() => setMenu((o) => !o)}
      >
        <Icon name="more" size={18} />
      </button>
      {menu && (
        <ColumnMenu
          anchor={menuBtn.current!}
          column={column}
          first={index === 0}
          last={index === columns.length - 1}
          onClose={(refocus) => { setMenu(false); if (refocus) menuBtn.current?.focus(); }}
          onRename={() => setRenaming(true)}
          onColor={recolor}
          onMove={move}
          onDelete={remove}
        />
      )}
      {deleting && <MoveAndDeleteSheet column={column} columns={columns} onClose={() => setDeleting(false)} />}
    </header>
  );
}

function ColumnMenu({ anchor, column, first, last, onClose, onRename, onColor, onMove, onDelete }: {
  anchor: HTMLElement;
  column: Column;
  first: boolean;
  last: boolean;
  onClose: (refocus: boolean) => void;
  onRename: () => void;
  onColor: (c: ColumnColor) => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  // Menu em position: fixed (o quadro rola na horizontal e cortaria um menu absoluto)
  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const w = ref.current?.offsetWidth ?? 240;
    const h = ref.current?.offsetHeight ?? 300;
    const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
    const below = r.bottom + 4;
    setPos({ left, top: below + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 4) : below });
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [anchor]);

  useEffect(() => {
    const onDoc = (e: Event) => !ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node) && onClose(false);
    const onScroll = (e: Event) => !ref.current?.contains(e.target as Node) && onClose(false);
    document.addEventListener("pointerdown", onDoc);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [anchor, onClose]);

  const onKey = (e: KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem],[role=menuitemradio]") ?? [])].filter((x) => !(x as HTMLButtonElement).disabled);
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { e.preventDefault(); onClose(true); }
    if (e.key === "Tab") onClose(false);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
  };

  const act = (fn: () => void, refocus = false) => () => { onClose(refocus); fn(); };

  return (
    <div ref={ref} className={s.colMenu} role="menu" aria-label={`Etapa ${column.name}`} onKeyDown={onKey}
      style={pos ? { top: pos.top, left: pos.left } : { visibility: "hidden" }}>
      {first && <p className={s.colMenuNote}><Icon name="flag" size={14} />Novos pedidos entram nesta etapa</p>}
      <MenuBtn icon="edit" onClick={act(onRename)}>Renomear</MenuBtn>
      <div className={s.colMenuLabel} id={`cor-${column.id}`}>Cor</div>
      <div className={s.colMenuColors} role="group" aria-labelledby={`cor-${column.id}`}>
        {COLUMN_COLORS.map((c) => (
          <button key={c} type="button" role="menuitemradio" aria-checked={column.color === c} aria-label={COLUMN_COLOR_LABELS[c]} title={COLUMN_COLOR_LABELS[c]}
            className={s.colSwatch} style={colorVar(c)} onClick={() => onColor(c)}>
            {column.color === c && <Icon name="check" size={14} />}
          </button>
        ))}
      </div>
      <hr className={s.colMenuSep} />
      <MenuBtn icon="left" disabled={first} onClick={act(() => onMove(-1), true)}>Mover para a esquerda</MenuBtn>
      <MenuBtn icon="right" disabled={last} onClick={act(() => onMove(1), true)}>Mover para a direita</MenuBtn>
      <hr className={s.colMenuSep} />
      <MenuBtn icon="trash" danger onClick={act(onDelete)}>Excluir etapa</MenuBtn>
    </div>
  );
}

function MenuBtn({ icon, danger, disabled, onClick, children }: { icon: IconName; danger?: boolean; disabled?: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" role="menuitem" className={[s.colMenuItem, danger && s.colMenuDanger].filter(Boolean).join(" ")} disabled={disabled} onClick={onClick}>
      <Icon name={icon} size={18} />{children}
    </button>
  );
}

/** Campo de nome inline: Enter salva, Esc cancela, sair do campo salva. */
function NameInput({ initial = "", label, placeholder, onDone, onCancel }: {
  initial?: string; label: string; placeholder?: string; onDone: (v: string) => void; onCancel: () => void;
}) {
  const [v, setV] = useState(initial);
  const done = useRef(false);
  const finish = (fn: () => void) => { if (done.current) return; done.current = true; fn(); };
  return (
    <input
      className={s.columnNameInput}
      aria-label={label}
      placeholder={placeholder}
      value={v}
      maxLength={60}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); finish(() => onDone(v)); }
        if (e.key === "Escape") { e.preventDefault(); finish(onCancel); }
      }}
      onBlur={() => finish(() => onDone(v))}
    />
  );
}

/** Coluna fantasma no fim do quadro para criar etapas sem sair dele. */
export function AddColumn({ columns }: { columns: Column[] }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  const save = useSaveColumn();
  const toast = useToast();
  const used = new Set(columns.map((c) => c.color));
  const color = COLUMN_COLORS.find((c) => c !== "gray" && !used.has(c)) ?? "gray";

  const create = (name: string) => {
    const v = name.trim();
    if (!v) return setOpen(false);
    save.mutate({ name: v, color }, {
      onSuccess: () => setKey((k) => k + 1), // continua aberto para criar a próxima, como no Trello
      onError: (e) => { toast(errorMessage(e), { type: "error" }); setOpen(false); },
    });
  };

  return (
    <div className={s.addColumn} data-col="nova">
      {open ? (
        <div className={s.addColumnForm}>
          <Dot color={color} />
          <NameInput key={key} label="Nome da nova etapa" placeholder="Nome da etapa" onDone={create} onCancel={() => setOpen(false)} />
        </div>
      ) : (
        <button type="button" className={s.addColumnBtn} onClick={() => setOpen(true)}>
          <Icon name="plus" size={18} />Nova etapa
        </button>
      )}
      {open && <p className={s.addColumnHint}>Enter para criar · Esc para cancelar</p>}
    </div>
  );
}

function MoveAndDeleteSheet({ column, columns, onClose }: { column: Column; columns: Column[]; onClose: () => void }) {
  const others = columns.filter((c) => c.id !== column.id);
  const [target, setTarget] = useState(others[0]?.id);
  const del = useDeleteColumn();
  const toast = useToast();
  return (
    <Sheet
      variant="sheet"
      title="Excluir etapa"
      onClose={onClose}
      footer={
        <>
          <Button variant="link" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancelar</Button>
          <Button
            variant="dark"
            loading={del.isPending}
            onClick={(e) => {
              const dialog = e.currentTarget.closest("dialog");
              del.mutate({ id: column.id, moveTo: target }, {
                onSuccess: () => { dialog?.close(); toast("Etapa excluída e pedidos movidos"); },
                onError: (ex) => toast(errorMessage(ex), { type: "error" }),
              });
            }}
          >
            Mover e excluir
          </Button>
        </>
      }
    >
      <Field as="fieldset" label={`“${column.name}” tem ${plural(column.card_count, "pedido", "pedidos")}. Para onde devem ir?`}>
        {() => (
          <div className={choicesClass}>
            {others.map((c) => (
              <Choice key={c.id} type="radio" name="to" value={c.id} checked={target === c.id} onChange={() => setTarget(c.id)}
                label={<span className="row"><Dot color={c.color} />{c.name}</span>} />
            ))}
          </div>
        )}
      </Field>
    </Sheet>
  );
}
