// Utilitários compartilhados entre o painel e o formulário público.

// Ícones (traço 2px, 24x24, estilo linear consistente)
const paths = {
  board: '<rect x="3" y="3" width="7" height="18" rx="2"/><rect x="14" y="3" width="7" height="11" rx="2"/>',
  form: '<path d="M9 3h6a1 1 0 0 1 1 1v1H8V4a1 1 0 0 1 1-1Z"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h4"/>',
  columns: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  upload: '<path d="M12 15V4M7 9l5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M9 7V4h6v3"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
  move: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 18v1a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1"/>',
  duplicate: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  share: '<path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
};

export function icon(name, cls = "icon") {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name] ?? ""}</svg>`;
}

export const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="8" fill="currentColor"/><path d="M10 9h8.5a5.5 5.5 0 0 1 0 11H14v4h-4V9Zm4 3.6v3.8h4.3a1.9 1.9 0 0 0 0-3.8H14Z" fill="#fff"/></svg>`;

export function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** Cria um elemento a partir de HTML. */
export function h(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function api(path, { method = "GET", body, headers = {}, raw = false } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body !== undefined && !raw ? { "content-type": "application/json", ...headers } : headers,
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Sem conexão com a internet.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/api/auth/")) window.dispatchEvent(new CustomEvent("auth:required"));
    throw new ApiError(res.status, data.error || "Algo deu errado.", data.details);
  }
  return data;
}

let toastRoot;
export function toast(message, { type = "info", timeout = 4000 } = {}) {
  if (!toastRoot) {
    toastRoot = h('<div class="toasts" role="status" aria-live="polite"></div>');
    document.body.append(toastRoot);
  }
  const node = h(`<div class="toast ${type === "error" ? "toast--error" : ""}">${icon(type === "error" ? "alert" : "check")}<span>${esc(message)}</span></div>`);
  toastRoot.append(node);
  setTimeout(() => node.remove(), timeout);
}

const dateFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" });
const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" });
export const fmtDate = (ms) => dateFmt.format(new Date(ms));
export const fmtDateTime = (ms) => dateTimeFmt.format(new Date(ms));
export function fmtIsoDate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" }).format(new Date(y, m - 1, d));
}
export function relTime(ms) {
  const diff = (Date.now() - ms) / 1000;
  const rtf = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });
  if (diff < 60) return "agora";
  if (diff < 3600) return rtf.format(-Math.round(diff / 60), "minute");
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), "hour");
  if (diff < 86400 * 7) return rtf.format(-Math.round(diff / 86400), "day");
  return fmtDate(ms);
}

/**
 * Abre um <dialog> como bottom sheet (mobile) / modal (desktop).
 * Retorna { el, body, foot, close }. onClose é chamado ao fechar.
 */
export function sheet({ title, body = "", foot = "", compact = false, onClose } = {}) {
  const el = h(`
    <dialog class="sheet ${compact ? "sheet--compact" : ""}" aria-labelledby="sheet-title">
      <header class="sheet__head">
        <button class="icon-btn sheet__close" type="button" aria-label="Fechar">${icon("close")}</button>
        <h2 id="sheet-title">${esc(title)}</h2>
      </header>
      <div class="sheet__body"></div>
      ${foot !== null ? '<footer class="sheet__foot"></footer>' : ""}
    </dialog>`);
  const bodyEl = el.querySelector(".sheet__body");
  const footEl = el.querySelector(".sheet__foot");
  if (typeof body === "string") bodyEl.innerHTML = body; else bodyEl.append(body);
  if (footEl) { if (typeof foot === "string") footEl.innerHTML = foot; else footEl.append(foot); if (!foot) footEl.remove(); }
  const opener = document.activeElement;
  const close = () => el.close();
  el.querySelector(".sheet__close").addEventListener("click", close);
  el.addEventListener("click", (e) => { if (e.target === el) close(); }); // toque fora
  el.addEventListener("close", () => {
    el.remove();
    document.body.style.overflow = "";
    onClose?.();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  });
  document.body.append(el);
  document.body.style.overflow = "hidden";
  el.showModal();
  return { el, body: bodyEl, foot: footEl, close };
}

/** Confirmação no padrão "ação destrutiva" (rótulo do botão descreve a ação). */
export function confirmDialog({ title, message, confirmLabel = "Confirmar", danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    const s = sheet({
      title,
      compact: true,
      body: `<p class="muted">${esc(message)}</p>`,
      foot: `<button class="btn btn--link" type="button" data-cancel>Cancelar</button>
             <button class="btn ${danger ? "btn--dark" : "btn--primary"}" type="button" data-ok>${esc(confirmLabel)}</button>`,
      onClose: () => resolve(result),
    });
    s.foot.querySelector("[data-cancel]").onclick = s.close;
    s.foot.querySelector("[data-ok]").onclick = () => { result = true; s.close(); };
    s.foot.querySelector("[data-ok]").focus();
  });
}

export function debounce(fn, ms = 250) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const QUESTION_TYPES = {
  short_text: "Resposta curta",
  long_text: "Parágrafo",
  single_choice: "Múltipla escolha (uma)",
  multiple_choice: "Caixas de seleção (várias)",
  dropdown: "Lista suspensa",
  date: "Data",
  number: "Número",
  email: "E-mail",
  phone: "Telefone",
  url: "Link",
  images: "Upload de imagens",
};

export const COLUMN_COLORS = {
  gray: "Cinza", blue: "Azul", teal: "Turquesa", green: "Verde",
  yellow: "Amarelo", orange: "Laranja", red: "Vermelho", purple: "Roxo",
};
