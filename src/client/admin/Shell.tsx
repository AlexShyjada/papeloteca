import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, Outlet, useLocation, useMatches } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { isIOS, isStandalone, useInstallPrompt, useOnline } from "../lib/pwa";
import { Icon, type IconName } from "../ui/Icon";
import { Button, IconButton, iconButtonClass, useTopbarSlot } from "../ui/Button";
import { ShareSheet } from "./board/ShareSheet";
import { Logo } from "../ui/Logo";
import { Sheet } from "../ui/Sheet";
import { ChangePasswordSheet } from "./ChangePasswordSheet";
import { setSession, useMe } from "./queries";
import { USER_ROLE_LABELS } from "../../shared/types";
import s from "./Shell.module.css";

// "Pedidos" reúne duas visões: o quadro (/) e os clientes (/clients)
const NAV: { to: string; label: string; icon: IconName; adminOnly?: boolean; also?: string[] }[] = [
  { to: "/", label: "Pedidos", icon: "board", also: ["/clients"] },
  { to: "/forms", label: "Formulários", icon: "form" },
  { to: "/users", label: "Usuários", icon: "users", adminOnly: true },
];

const isActive = (pathname: string, n: (typeof NAV)[number]) =>
  (n.to === "/" ? pathname === "/" : pathname.startsWith(n.to)) || !!n.also?.some((p) => pathname.startsWith(p));

type Handle = { title?: string; back?: string };

export function Shell() {
  const matches = useMatches();
  const handle = (matches.at(-1)?.handle ?? {}) as Handle;
  const location = useLocation();
  const online = useOnline();
  const [scrolled, setScrolled] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  // Ao trocar de tela: título da aba + foco no conteúdo (leitores de tela anunciam a nova página)
  useEffect(() => {
    document.title = `${handle.title ?? "Painel"} · Papeloteca`;
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname, handle.title]);

  const flush = location.pathname === "/" || location.pathname.startsWith("/clients") || /^\/forms\/.+/.test(location.pathname);
  const me = useMe();
  const nav = NAV.filter((n) => !n.adminOnly || me.role === "admin");

  return (
    <div className={s.app}>
      <header className={s.topbar} data-scrolled={scrolled}>
        {handle.back && (
          <Link to={handle.back} className={`${iconButtonClass} ${s.back}`} aria-label="Voltar">
            <Icon name="left" />
          </Link>
        )}
        <span className={s.pageTitle} aria-hidden="true">{handle.title}</span>
        <div className={s.actions} id="topbar-actions" />
      </header>

      {/* Tablet/desktop: sidebar de ferramenta (navegação à esquerda, conta no rodapé) */}
      <aside className={s.sidebar}>
        <Link to="/" className={s.workspace} aria-label="Papeloteca — ir para o quadro"><Logo /></Link>
        <nav className={s.sideNav} aria-label="Principal">
          {nav.map((n) => {
            const on = isActive(location.pathname, n);
            return (
              <Link key={n.to} to={n.to} aria-current={on ? "page" : undefined} className={[s.sideItem, on && s.active].filter(Boolean).join(" ")}>
                <Icon name={n.icon} size={20} />
                <span>{n.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className={s.sideFoot}>
          <AccountMenu variant="sidebar" />
        </div>
      </aside>

      <main ref={mainRef} className={[s.main, flush && s.mainFlush].filter(Boolean).join(" ")} tabIndex={-1} style={{ outline: "none" }}>
        <Outlet />
      </main>

      {/* Barra de navegação M3 (só no celular) */}
      <nav className={s.navbar} aria-label="Principal" style={{ gridTemplateColumns: `repeat(${nav.length + 1}, 1fr)` }}>
        {nav.map((n) => {
          const on = isActive(location.pathname, n);
          return (
            <Link key={n.to} to={n.to} aria-current={on ? "page" : undefined} className={[s.navItem, on && s.active].filter(Boolean).join(" ")}>
              <span className={s.indicator}><Icon name={n.icon} size={24} /></span>
              <span>{n.label}</span>
            </Link>
          );
        })}
        <AccountMenu variant="navbar" />
      </nav>

      {!online && <div className={s.offline} role="status">Você está offline</div>}
    </div>
  );
}

function AccountMenu({ variant }: { variant: "navbar" | "sidebar" }) {
  const [open, setOpen] = useState(false);
  const [installHelp, setInstallHelp] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const install = useInstallPrompt();
  const qc = useQueryClient();

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("click", onDoc);
    wrap.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => document.removeEventListener("click", onDoc);
  }, [open]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    const items = [...(wrap.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { setOpen(false); wrap.current?.querySelector<HTMLElement>("[aria-haspopup]")?.focus(); }
    if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
  };

  const me = useMe();

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setSession(qc, null);
  }

  const toggle = () => setOpen((o) => !o);

  return (
    <div className={[s.menuWrap, variant === "sidebar" ? s.menuWrapSide : s.menuWrapNav].join(" ")} ref={wrap}>
      {variant === "navbar" ? (
        <button type="button" className={[s.navItem, open && s.active].filter(Boolean).join(" ")} aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.stopPropagation(); toggle(); }}>
          <span className={s.indicator}><Icon name="user" size={24} /></span>
          <span>Conta</span>
        </button>
      ) : (
        <button className={s.profile} type="button" aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.stopPropagation(); toggle(); }}>
          <span className={s.avatar}><Icon name="user" size={16} /></span>
          <span className={s.profileText}>
            <strong>{me.name}</strong>
            <span>{USER_ROLE_LABELS[me.role]}</span>
          </span>
          <Icon name="up" size={16} />
        </button>
      )}
      {open && (
        <div className={s.menu} role="menu" onKeyDown={onMenuKey}>
          <div className={s.menuHead}>
            <strong>{me.name}</strong>
            <span>{me.email}</span>
          </div>
          <hr className={s.menuSep} />
          <MenuItem icon="lock" onClick={() => { setOpen(false); setChangingPassword(true); }}>Alterar senha</MenuItem>
          {!isStandalone() && (
            <MenuItem icon="download" onClick={async () => { setOpen(false); if (install) await install(); else setInstallHelp(true); }}>
              Instalar app
            </MenuItem>
          )}
          <hr className={s.menuSep} />
          <MenuItem icon="logout" onClick={logout}>Sair</MenuItem>
        </div>
      )}
      {installHelp && <InstallHelp onClose={() => setInstallHelp(false)} />}
      {changingPassword && <ChangePasswordSheet onClose={() => setChangingPassword(false)} />}
    </div>
  );
}

function MenuItem({ icon, onClick, children }: { icon: IconName; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="menuitem" className={s.menuItem} onClick={onClick}>
      <Icon name={icon} />
      {children}
    </button>
  );
}

function InstallHelp({ onClose }: { onClose: () => void }) {
  return (
    <Sheet variant="sheet" title="Instalar o app" onClose={onClose}>
      {isIOS() ? (
        <ol className="stack" style={{ paddingLeft: 20, margin: 0 }}>
          <li>Toque em <strong>Compartilhar</strong> <Icon name="share" size={16} /> na barra do Safari.</li>
          <li>Escolha <strong>Adicionar à Tela de Início</strong>.</li>
          <li>Toque em <strong>Adicionar</strong>.</li>
        </ol>
      ) : (
        <p className="muted">
          Abra o menu do navegador (⋮) e escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.
          No computador, use o ícone de instalação na barra de endereço do Chrome ou Edge.
        </p>
      )}
    </Sheet>
  );
}

/**
 * Topo de Pedidos, idêntico nas abas Quadro e Clientes (título, contagem, envio do formulário e abas):
 * trocar de aba muda só o conteúdo, nunca o cabeçalho.
 */
export type TopSearch = { value: string; onChange: (v: string) => void; placeholder: string };

export function PedidosTop({ meta, search }: { meta?: string; search?: TopSearch }) {
  const [sharing, setSharing] = useState(false);
  const [searching, setSearching] = useState(false);
  const slot = useTopbarSlot();
  const closeSearch = () => { search?.onChange(""); setSearching(false); };
  return (
    <div className={s.pedidosTop}>
      <div className={s.pedidosHead}>
        <h1>Pedidos</h1>
        {meta && <span className={s.pedidosMeta}>{meta}</span>}
        <span className="spacer" />
        <Button size="sm" icon="share" onClick={() => setSharing(true)}>Enviar formulário</Button>
      </div>
      <PedidosTabs />
      {/* Celular: busca e envio na barra do topo; a lupa abre a busca ocupando a barra */}
      {slot && createPortal(
        <>
          {search && <IconButton icon="search" label="Buscar" onClick={() => setSearching(true)} />}
          <IconButton icon="share" label="Enviar formulário" onClick={() => setSharing(true)} />
          {searching && search && (
            <div className={s.topSearch} role="search">
              <IconButton icon="left" label="Fechar busca" onClick={closeSearch} />
              <input
                type="search" autoFocus enterKeyHint="search" autoComplete="off" aria-label={search.placeholder}
                placeholder={search.placeholder} value={search.value}
                onChange={(e) => search.onChange(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && closeSearch()}
              />
              {search.value && <IconButton icon="close" label="Limpar busca" onClick={() => search.onChange("")} />}
            </div>
          )}
        </>,
        slot
      )}
      {sharing && <ShareSheet onClose={() => setSharing(false)} />}
    </div>
  );
}

/** Alterna as duas visões de Pedidos: quadro (etapas) e clientes. */
function PedidosTabs({ className }: { className?: string }) {
  const { pathname } = useLocation();
  const tabs: { to: string; label: string; icon: IconName }[] = [
    { to: "/", label: "Quadro", icon: "board" },
    { to: "/clients", label: "Clientes", icon: "contacts" },
  ];
  return (
    <nav className={[s.viewTabs, className].filter(Boolean).join(" ")} aria-label="Visões de pedidos">
      {tabs.map((t) => {
        const on = t.to === "/" ? pathname === "/" : pathname.startsWith(t.to);
        return (
          <Link key={t.to} to={t.to} className={s.viewTab} aria-current={on ? "page" : undefined}>
            <Icon name={t.icon} size={18} />{t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Cabeçalho de página: título + ação no desktop. No celular o título já está no top app bar. */
export function PageHeader({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <>
      <div className={s.pageHead}>
        <div>
          <h1>{title}</h1>
          {text && <p>{text}</p>}
        </div>
        <span className="spacer" />
        {action && <div className={s.pageHeadAction}>{action}</div>}
      </div>
      {text && <p className={s.pageHeadMobileText} aria-hidden="true">{text}</p>}
    </>
  );
}
