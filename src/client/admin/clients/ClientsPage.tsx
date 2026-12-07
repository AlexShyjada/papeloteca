import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import {
  type Client, CLIENT_COOLING_DAYS, CLIENT_INACTIVE_DAYS, formatCPF, formatPhone, onlyDigits,
} from "../../../shared/types";
import { errorMessage } from "../../lib/api";
import { fmtDate, plural } from "../../lib/format";
import { Button, buttonClass } from "../../ui/Button";
import { Dot } from "../../ui/Chip";
import { EmptyState, ErrorState, Skeleton } from "../../ui/Feedback";
import { Field, Input, Textarea } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { PageHeader } from "../Shell";
import { useClient, useClients, useUpdateClient } from "../queries";
import s from "./Clients.module.css";

const DAY = 86_400_000;
type Filter = "all" | "top" | "away";
type Sort = "orders" | "oldest" | "recent" | "name";

export const daysSince = (t: number | null) => (t ? Math.floor((Date.now() - t) / DAY) : null);

/** Situação pelo tempo sem pedir: ativo, esfriando ou sumido. */
export function clientStatus(c: Pick<Client, "last_order_at">) {
  const d = daysSince(c.last_order_at);
  if (d === null) return { key: "none", label: "Sem pedidos" } as const;
  if (d >= CLIENT_INACTIVE_DAYS) return { key: "away", label: "Sumido" } as const;
  if (d >= CLIENT_COOLING_DAYS) return { key: "cooling", label: "Esfriando" } as const;
  return { key: "active", label: "Ativo" } as const;
}

const ago = (d: number | null) => (d === null ? "—" : d === 0 ? "hoje" : d === 1 ? "ontem" : `há ${d} dias`);
const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? "";
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** Link do WhatsApp com mensagem pronta (tom de reencontro para quem sumiu). */
export function whatsappLink(c: Pick<Client, "name" | "phone" | "last_order_at">) {
  const d = daysSince(c.last_order_at);
  const msg = d !== null && d >= CLIENT_COOLING_DAYS
    ? `Oi, ${firstName(c.name)}! Aqui é da Papeloteca ♥ Faz um tempinho que a gente não se fala. Tem algum projeto novo vindo por aí? Vamos adorar ajudar!`
    : `Oi, ${firstName(c.name)}! Aqui é da Papeloteca ♥`;
  return `https://wa.me/55${onlyDigits(c.phone)}?text=${encodeURIComponent(msg)}`;
}

export function ClientsPage() {
  const clients = useClients();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("orders");
  const openId = params.get("cliente");

  const stats = useMemo(() => {
    const list = clients.data ?? [];
    return {
      total: list.length,
      recurring: list.filter((c) => c.order_count >= 2).length,
      away: list.filter((c) => clientStatus(c).key === "away").length,
    };
  }, [clients.data]);

  // "Mais pedem": a partir do 2º pedido, os 20% do topo (no mínimo 1)
  const topCut = useMemo(() => {
    const counts = (clients.data ?? []).map((c) => c.order_count).sort((a, b) => b - a);
    return Math.max(2, counts[Math.max(0, Math.ceil(counts.length * 0.2) - 1)] ?? 2);
  }, [clients.data]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qd = onlyDigits(q);
    let out = (clients.data ?? []).filter((c) =>
      !q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || (qd.length >= 3 && (c.phone.includes(qd) || (c.cpf ?? "").includes(qd))));
    if (filter === "top") out = out.filter((c) => c.order_count >= topCut);
    if (filter === "away") out = out.filter((c) => clientStatus(c).key === "away");
    const by: Record<Sort, (a: Client, b: Client) => number> = {
      orders: (a, b) => b.order_count - a.order_count || (b.last_order_at ?? 0) - (a.last_order_at ?? 0),
      oldest: (a, b) => (a.last_order_at ?? 0) - (b.last_order_at ?? 0),
      recent: (a, b) => (b.last_order_at ?? 0) - (a.last_order_at ?? 0),
      name: (a, b) => a.name.localeCompare(b.name, "pt-BR"),
    };
    return [...out].sort(by[sort]);
  }, [clients.data, query, filter, sort, topCut]);

  const open = (id: string) => setParams((p) => { p.set("cliente", id); return p; });
  const close = () => setParams((p) => { p.delete("cliente"); return p; }, { replace: true });

  return (
    <div className={s.page}>
      <PageHeader title="Clientes" text="Quem mais pede e quem está há tempo sem pedir. Cada envio de formulário cria ou atualiza o cliente." />

      {clients.isPending ? <Skeleton style={{ height: 320 }} /> : clients.isError ? (
        <ErrorState error={clients.error} onRetry={() => clients.refetch()} />
      ) : !clients.data.length ? (
        <EmptyState icon="contacts" title="Nenhum cliente ainda" text="Os clientes aparecem aqui quando alguém preenche um formulário." />
      ) : (
        <>
          <div className={s.stats}>
            <button type="button" className={s.stat} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              <strong>{stats.total}</strong><span>clientes</span>
            </button>
            <button type="button" className={s.stat} aria-pressed={filter === "top"} onClick={() => { setFilter("top"); setSort("orders"); }}>
              <strong>{stats.recurring}</strong><span>pedem com frequência</span>
            </button>
            <button type="button" className={`${s.stat} ${s.statAway}`} aria-pressed={filter === "away"} onClick={() => { setFilter("away"); setSort("oldest"); }}>
              <strong>{stats.away}</strong><span>sem pedir há {CLIENT_INACTIVE_DAYS}+ dias</span>
            </button>
          </div>

          <div className={s.toolbar}>
            <label className={s.search}>
              <Icon name="search" size={18} />
              <span className="sr-only">Buscar clientes</span>
              <input type="search" placeholder="Buscar por nome, e-mail, telefone ou CPF" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <div className={s.segmented} role="radiogroup" aria-label="Filtrar clientes">
              {([["all", "Todos"], ["top", "Mais pedem"], ["away", "Sumidos"]] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={filter === k} onClick={() => { setFilter(k); if (k === "away") setSort("oldest"); if (k === "top") setSort("orders"); }}>{l}</button>
              ))}
            </div>
            <label className={s.sort}>
              <span>Ordenar</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="orders">Mais pedidos</option>
                <option value="oldest">Mais tempo sem pedir</option>
                <option value="recent">Pedido mais recente</option>
                <option value="name">Nome (A–Z)</option>
              </select>
            </label>
          </div>

          <div className={s.table} role="list" aria-label="Clientes">
            <div className={s.head} aria-hidden="true"><span>Cliente</span><span>Telefone</span><span>Pedidos</span><span>Último pedido</span><span>Situação</span><span /></div>
            {list.map((c, i) => {
              const st = clientStatus(c);
              const d = daysSince(c.last_order_at);
              return (
                <div key={c.id} className={s.row} role="listitem">
                  <button type="button" className={s.rowMain} onClick={() => open(c.id)}>
                    <span className={s.avatar} aria-hidden="true">{initials(c.name)}</span>
                    <span className={s.who}>
                      <strong>{c.name}</strong>
                      <span className={s.sub}>{c.email}</span>
                      <span className={`${s.sub} ${s.mobileOnly}`}>{plural(c.order_count, "pedido", "pedidos")} · último {ago(d)}</span>
                    </span>
                    {filter !== "away" && sort === "orders" && i < 3 && c.order_count >= 2 && <span className={s.rank} title="Entre os que mais pedem">#{i + 1}</span>}
                  </button>
                  <span className={s.cell}>{c.phone ? formatPhone(c.phone) : "—"}</span>
                  <span className={s.cellNum}>{c.order_count}</span>
                  <span className={s.cell} title={c.last_order_at ? fmtDate(c.last_order_at) : undefined}>{ago(d)}</span>
                  <span className={s.cell}><span className={s.status} data-status={st.key}>{st.label}</span></span>
                  <span className={s.actions}>
                    {c.phone && (
                      <a className={s.iconLink} href={whatsappLink(c)} target="_blank" rel="noopener" aria-label={`Chamar ${c.name} no WhatsApp`} title="WhatsApp">
                        <Icon name="whatsapp" size={20} />
                      </a>
                    )}
                    <a className={s.iconLink} href={`mailto:${c.email}`} aria-label={`Enviar e-mail para ${c.name}`} title="E-mail"><Icon name="mail" size={20} /></a>
                  </span>
                </div>
              );
            })}
            {!list.length && <p className={s.none}>Nenhum cliente encontrado.</p>}
          </div>
        </>
      )}
      {openId && <ClientSheet id={openId} onClose={close} />}
    </div>
  );
}

function ClientSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const client = useClient(id);
  const update = useUpdateClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", cpf: "", notes: "" });

  const c = client.data;
  const st = c ? clientStatus(c) : null;
  const d = c ? daysSince(c.last_order_at) : null;

  function startEdit() {
    if (!c) return;
    setForm({ name: c.name, phone: formatPhone(c.phone), cpf: c.cpf ? formatCPF(c.cpf) : "", notes: c.notes });
    setEditing(true);
  }
  function save() {
    update.mutate({ id, ...form }, {
      onSuccess: () => { setEditing(false); toast("Cliente atualizado"); },
      onError: (e) => toast(errorMessage(e), { type: "error" }),
    });
  }

  return (
    <Sheet title={c?.name ?? "Cliente"} onClose={onClose}
      footer={c && !editing ? (
        <>
          <Button variant="link" icon="edit" onClick={startEdit}>Editar</Button>
          {c.phone && <a className={buttonClass({ variant: "dark" })} href={whatsappLink(c)} target="_blank" rel="noopener"><Icon name="whatsapp" size={18} />Chamar no WhatsApp</a>}
        </>
      ) : editing ? (
        <>
          <Button variant="link" onClick={() => setEditing(false)}>Cancelar</Button>
          <Button variant="dark" onClick={save} loading={update.isPending}>Salvar</Button>
        </>
      ) : undefined}>
      {client.isPending ? <Skeleton style={{ height: 240 }} /> : client.isError ? <ErrorState error={client.error} onRetry={() => client.refetch()} /> : c && (
        <div className="stack">
          {editing ? (
            <>
              <Field label="Nome completo">{(f) => <Input id={f.id} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
              <Field label="Telefone / WhatsApp">{(f) => <Input id={f.id} type="tel" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: formatPhone(e.target.value) })} />}</Field>
              <Field label="CPF" optional>{(f) => <Input id={f.id} inputMode="numeric" value={form.cpf} onChange={(e) => setForm({ ...form, cpf: formatCPF(e.target.value) })} />}</Field>
              <Field label="Anotações" optional help="Só a equipe vê.">{(f) => <Textarea id={f.id} rows={4} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />}</Field>
            </>
          ) : (
            <>
              <div className={s.kpis}>
                <div><strong>{c.order_count}</strong><span>{c.order_count === 1 ? "pedido" : "pedidos"}</span></div>
                <div><strong>{ago(d)}</strong><span>último pedido</span></div>
                <div><span className={s.status} data-status={st!.key}>{st!.label}</span><span>cliente desde {c.first_order_at ? fmtDate(c.first_order_at) : fmtDate(c.created_at)}</span></div>
              </div>
              {st!.key === "away" && <p className={s.nudge}><Icon name="clock" size={18} />Está há {d} dias sem pedir. Que tal mandar uma mensagem?</p>}
              <dl className={s.info}>
                <div><dt>E-mail</dt><dd><a href={`mailto:${c.email}`}>{c.email}</a></dd></div>
                <div><dt>Telefone</dt><dd>{c.phone ? formatPhone(c.phone) : "—"}</dd></div>
                <div><dt>CPF</dt><dd>{c.cpf ? formatCPF(c.cpf) : "Não informado"}</dd></div>
                {c.notes && <div><dt>Anotações</dt><dd style={{ whiteSpace: "pre-wrap" }}>{c.notes}</dd></div>}
              </dl>
              <h3 className={s.ordersTitle}>Pedidos</h3>
              <ul className={s.orders}>
                {c.orders.map((o) => (
                  <li key={o.id}>
                    <button type="button" onClick={() => navigate(`/?pedido=${o.id}`)}>
                      <span><strong>{o.title}</strong><small>{o.form_title} · {fmtDate(o.created_at)}</small></span>
                      <span className={s.stage}><Dot color={o.column_color} />{o.column_name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

