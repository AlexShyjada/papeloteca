import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { QuestionType } from "../../../shared/types";
import { Icon } from "../../ui/Icon";
import { TYPE_GROUPS, TYPE_META } from "./questionTypes";
import s from "./Forms.module.css";

const ORDER = TYPE_GROUPS.flatMap((g) => g.types);

/**
 * Select personalizado do tipo de resposta (padrão "listbox" do WAI-ARIA):
 * botão que abre um menu com ícones e grupos. Setas navegam, Enter/Espaço escolhe, Esc fecha.
 * O menu usa position: fixed para não ser cortado pela rolagem do roteiro.
 */
export function TypeSelect({ value, onChange, compact, label = "Tipo de resposta" }: {
  value: QuestionType; onChange: (t: QuestionType) => void; compact?: boolean; label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(value);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number }>({ left: 0, width: 0 });
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const width = Math.max(r.width, 260);
    const left = Math.min(r.left, innerWidth - width - 8);
    const below = innerHeight - r.bottom;
    setPos(below > 360 || below > r.top ? { left, top: r.bottom + 4, width } : { left, bottom: innerHeight - r.top + 4, width });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setActive(value);
    list.current?.focus();
    const close = (e: Event) => { if (!list.current?.contains(e.target as Node) && e.target !== btn.current) setOpen(false); };
    const onScroll = (e: Event) => { if (!list.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    addEventListener("scroll", onScroll, true);
    addEventListener("resize", () => setOpen(false), { once: true });
    return () => { document.removeEventListener("pointerdown", close); removeEventListener("scroll", onScroll, true); };
  }, [open, value]);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-type="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const choose = (t: QuestionType) => { onChange(t); setOpen(false); btn.current?.focus(); };
  const onKey = (e: React.KeyboardEvent) => {
    const i = ORDER.indexOf(active);
    if (e.key === "ArrowDown") { e.preventDefault(); setActive(ORDER[(i + 1) % ORDER.length]); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(ORDER[(i - 1 + ORDER.length) % ORDER.length]); }
    else if (e.key === "Home") { e.preventDefault(); setActive(ORDER[0]); }
    else if (e.key === "End") { e.preventDefault(); setActive(ORDER[ORDER.length - 1]); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(active); }
    else if (e.key === "Escape" || e.key === "Tab") { setOpen(false); btn.current?.focus(); }
  };

  const meta = TYPE_META[value];
  return (
    <>
      <button
        ref={btn} type="button" className={compact ? s.typeChip : s.typeTrigger}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={`${label}: ${meta.label}`}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); } }}
      >
        <Icon name={meta.icon} size={compact ? 12 : 18} />
        <span className={s.typeTriggerText}>{meta.label}{!compact && <small>{meta.hint}</small>}</span>
        <Icon name="down" size={compact ? 12 : 16} className={s.typeCaret} />
      </button>
      {open && (
        <ul
          ref={list} id={id} role="listbox" tabIndex={-1} aria-label={label} aria-activedescendant={`${id}-${active}`}
          className={s.typeMenu} style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width }} onKeyDown={onKey}
        >
          {TYPE_GROUPS.map((g) => (
            <li key={g.title} role="presentation">
              <span className={s.typeMenuGroup} aria-hidden="true">{g.title}</span>
              <ul role="group" aria-label={g.title} className={s.typeMenuList}>
                {g.types.map((t) => (
                  <li
                    key={t} id={`${id}-${t}`} role="option" data-type={t} aria-selected={t === value}
                    className={s.typeOption} data-active={t === active || undefined}
                    onPointerEnter={() => setActive(t)} onClick={() => choose(t)}
                  >
                    <Icon name={TYPE_META[t].icon} size={18} />
                    <span><strong>{TYPE_META[t].label}</strong><small>{TYPE_META[t].hint}</small></span>
                    {t === value && <Icon name="check" size={16} className={s.typeCheck} />}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
