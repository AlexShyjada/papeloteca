import {
  api, h, esc, icon, toast, sheet, confirmDialog, debounce, relTime, fmtDateTime, fmtIsoDate,
  LOGO, QUESTION_TYPES, COLUMN_COLORS,
} from "./ui.js";

const root = document.getElementById("app");
const state = { columns: [], submissions: [], forms: [], filter: { q: "", form: "" } };
const canDrag = matchMedia("(pointer: fine)").matches;
let installPrompt = null;
let leaveGuard = null; // função que retorna true se pode sair da tela atual

// ============================================================ PWA

window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; });
window.addEventListener("appinstalled", () => { installPrompt = null; toast("App instalado."); });
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

async function installApp() {
  if (installPrompt) {
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    return;
  }
  const ios = isIOS();
  sheet({
    title: "Instalar o app",
    compact: true,
    foot: null,
    body: ios
      ? `<ol class="stack" style="padding-left:20px">
           <li>Toque em <strong>Compartilhar</strong> ${icon("share", "icon icon--sm")} na barra do Safari.</li>
           <li>Escolha <strong>Adicionar à Tela de Início</strong>.</li>
           <li>Toque em <strong>Adicionar</strong>.</li>
         </ol>`
      : `<p class="muted">Abra o menu do navegador (⋮) e escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.
         No Chrome e Edge do computador, use o ícone de instalação na barra de endereço.</p>`,
  });
}

function updateOnline() {
  let b = document.querySelector(".offline-banner");
  if (navigator.onLine) { b?.remove(); return; }
  if (!b) document.body.append(h('<div class="offline-banner" role="status">Você está offline</div>'));
}
addEventListener("online", updateOnline);
addEventListener("offline", updateOnline);

// ============================================================ Boot / Auth

window.addEventListener("auth:required", () => renderLogin());

async function boot() {
  updateOnline();
  try {
    await api("/api/auth/me");
  } catch (e) {
    if (e.status === 401) return renderLogin();
    root.innerHTML = `<div class="empty">${icon("alert")}<h2>Não foi possível carregar</h2><p>${esc(e.message)}</p>
      <button class="btn btn--dark" onclick="location.reload()">Tentar novamente</button></div>`;
    return;
  }
  renderShell();
  route();
}

function renderLogin() {
  root.innerHTML = "";
  const view = h(`
    <main class="auth">
      <form class="auth__box" novalidate>
        <span class="logo">${LOGO}<span>papeloteca</span></span>
        <h1>Entrar no painel</h1>
        <p class="muted" style="margin:8px 0 24px">Acesse os briefings e o quadro de pedidos.</p>
        <div class="float">
          <input class="input" id="password" type="password" name="password" placeholder=" " autocomplete="current-password" required aria-describedby="login-error">
          <label for="password">Senha de administrador</label>
        </div>
        <p class="field__error" id="login-error" role="alert"></p>
        <button class="btn btn--primary btn--block" style="margin-top:16px" type="submit">Continuar</button>
      </form>
    </main>`);
  root.append(view);
  const form = view.querySelector("form");
  const input = form.password;
  const err = form.querySelector("#login-error");
  input.focus();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button");
    if (!input.value) { err.textContent = "Digite a senha."; input.setAttribute("aria-invalid", "true"); return; }
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner" aria-label="Entrando"></span>';
    try {
      await api("/api/auth/login", { method: "POST", body: { password: input.value } });
      boot();
    } catch (ex) {
      err.textContent = ex.message;
      input.setAttribute("aria-invalid", "true");
      btn.disabled = false;
      btn.textContent = "Continuar";
      input.select();
    }
  });
}

async function logout() {
  await api("/api/auth/logout", { method: "POST" }).catch(() => {});
  renderLogin();
}

// ============================================================ Shell / rotas

const NAV = [
  { href: "#/board", label: "Quadro", icon: "board" },
  { href: "#/forms", label: "Formulários", icon: "form" },
  { href: "#/columns", label: "Etapas", icon: "columns" },
];

function renderShell() {
  root.innerHTML = `
    <div class="app">
      <header class="topbar">
        <a class="logo" href="#/board" aria-label="Papeloteca — início">${LOGO}<span>papeloteca</span></a>
        <nav class="topnav" aria-label="Principal">
          ${NAV.map((n) => `<a href="${n.href}">${n.label}</a>`).join("")}
        </nav>
        <div class="topbar__actions">
          <button class="profile-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="profile-menu" aria-label="Menu da conta">
            ${icon("menu", "icon icon--sm")}<span class="avatar">${icon("user", "icon icon--sm")}</span>
          </button>
        </div>
      </header>
      <div class="menu" id="profile-menu" role="menu" hidden>
        <button role="menuitem" data-act="install">${icon("download")} Instalar app</button>
        <a role="menuitem" href="#/forms">${icon("form")} Formulários</a>
        <hr>
        <button role="menuitem" data-act="logout">${icon("logout")} Sair</button>
      </div>
      <main class="main" id="main" tabindex="-1"></main>
      <nav class="tabbar" aria-label="Principal">
        ${NAV.map((n) => `<a href="${n.href}">${icon(n.icon)}<span>${n.label}</span></a>`).join("")}
      </nav>
    </div>`;

  const btn = root.querySelector(".profile-btn");
  const menu = root.querySelector("#profile-menu");
  const setMenu = (open) => {
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    if (open) {
      menu.querySelector('[data-act="install"]').hidden = isStandalone();
      menu.querySelector("[role=menuitem]:not([hidden])").focus();
    }
  };
  btn.addEventListener("click", (e) => { e.stopPropagation(); setMenu(menu.hidden); });
  document.addEventListener("click", () => setMenu(false));
  menu.addEventListener("keydown", (e) => { if (e.key === "Escape") { setMenu(false); btn.focus(); } });
  menu.addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "install") installApp();
    if (act === "logout") logout();
  });
}

window.addEventListener("hashchange", () => {
  if (leaveGuard && !leaveGuard()) return;
  route();
});
window.addEventListener("beforeunload", (e) => { if (leaveGuard && !leaveGuard(true)) e.preventDefault(); });

function route() {
  leaveGuard = null;
  const main = document.getElementById("main");
  if (!main) return;
  const hash = location.hash || "#/board";
  const [, section, id] = hash.split("/");
  document.querySelectorAll(".topnav a, .tabbar a").forEach((a) => {
    a.toggleAttribute("aria-current", a.getAttribute("href") === `#/${section}`);
    if (a.hasAttribute("aria-current")) a.setAttribute("aria-current", "page");
  });
  main.classList.toggle("main--board", section === "board" || !section);
  main.innerHTML = "";
  if (section === "forms" && id) return renderFormEditor(main, id === "new" ? null : id);
  if (section === "forms") return renderForms(main);
  if (section === "columns") return renderColumns(main);
  return renderBoard(main);
}

function loadingView(main) {
  main.innerHTML = `<div style="padding:0 var(--gutter)"><div class="skeleton" style="height:56px;border-radius:999px;max-width:560px"></div>
    <div class="row" style="margin-top:24px;gap:12px;align-items:flex-start">${'<div class="skeleton" style="flex:0 0 min(86vw,300px);height:320px"></div>'.repeat(3)}</div></div>`;
}

function errorView(main, e, retry) {
  main.innerHTML = "";
  const v = h(`<div class="empty">${icon("alert")}<h2>Não foi possível carregar</h2><p>${esc(e.message)}</p><button class="btn btn--dark">Tentar novamente</button></div>`);
  v.querySelector("button").onclick = retry;
  main.append(v);
}

// ============================================================ Quadro (kanban)

async function loadBoard() {
  const [columns, submissions, forms] = await Promise.all([api("/api/columns"), api("/api/submissions"), api("/api/forms")]);
  Object.assign(state, { columns, submissions, forms });
}

async function renderBoard(main) {
  loadingView(main);
  try { await loadBoard(); } catch (e) { return errorView(main, e, () => renderBoard(main)); }
  main.innerHTML = "";

  const toolbar = h(`
    <div class="board-toolbar">
      <form class="searchbar" role="search">
        <label class="sr-only" for="q">Buscar pedidos</label>
        <input id="q" type="search" placeholder="Buscar por pedido ou cliente" value="${esc(state.filter.q)}" autocomplete="off" enterkeyhint="search">
        <span class="searchbar__go" aria-hidden="true">${icon("search", "icon icon--sm")}</span>
      </form>
      <div class="board-filters">
        <label class="sr-only" for="form-filter">Filtrar por formulário</label>
        <select class="chip chip--select" id="form-filter">
          <option value="">Todos os formulários</option>
          ${state.forms.map((f) => `<option value="${f.id}" ${state.filter.form === f.id ? "selected" : ""}>${esc(f.title)}</option>`).join("")}
        </select>
        <a class="chip" href="#/columns">${icon("columns", "icon icon--sm")}Gerenciar etapas</a>
      </div>
    </div>`);
  const stagebar = h('<nav class="stagebar" aria-label="Ir para etapa"></nav>');
  const board = h('<div class="board" aria-label="Quadro de pedidos"></div>');
  main.append(h('<h1 class="sr-only">Quadro de pedidos</h1>'), toolbar, stagebar, board);

  const q = toolbar.querySelector("#q");
  q.addEventListener("input", debounce(() => { state.filter.q = q.value; drawBoard(board, stagebar); }, 150));
  toolbar.querySelector("form").addEventListener("submit", (e) => e.preventDefault());
  toolbar.querySelector("#form-filter").addEventListener("change", (e) => { state.filter.form = e.target.value; drawBoard(board, stagebar); });

  if (!state.columns.length) {
    board.replaceWith(h(`<div class="empty">${icon("columns")}<h2>Nenhuma etapa</h2><p>Crie as etapas do seu fluxo para começar.</p><a class="btn btn--primary" href="#/columns">Criar etapas</a></div>`));
    return;
  }
  drawBoard(board, stagebar);
}

function visibleCards(columnId) {
  const q = state.filter.q.trim().toLowerCase();
  return state.submissions
    .filter((s) => s.column_id === columnId)
    .filter((s) => !state.filter.form || s.form_id === state.filter.form)
    .filter((s) => !q || `${s.title} ${s.client_name} ${s.client_email}`.toLowerCase().includes(q))
    .sort((a, b) => a.position - b.position);
}

function cardHTML(s, col) {
  return `
    <li data-id="${s.id}">
      <button class="kcard" type="button" ${canDrag ? 'draggable="true"' : ""} style="--c:var(--col-${col.color})"
        aria-label="${esc(s.title)}, ${esc(s.client_name)}. Etapa ${esc(col.name)}. Abrir detalhes">
        <span class="kcard__bar" aria-hidden="true"></span>
        <div class="kcard__form">${esc(s.form_title)}</div>
        <div class="kcard__title">${esc(s.title)}</div>
        <div class="kcard__client">${esc(s.client_name)}</div>
        <div class="kcard__meta">
          <span title="${esc(fmtDateTime(s.created_at))}">${icon("calendar", "icon icon--sm")}${esc(relTime(s.created_at))}</span>
          ${s.image_count ? `<span>${icon("image", "icon icon--sm")}${s.image_count}</span>` : ""}
          ${s.notes ? `<span>${icon("edit", "icon icon--sm")}Nota</span>` : ""}
        </div>
      </button>
    </li>`;
}

function drawBoard(board, stagebar) {
  const scroll = board.scrollLeft;
  board.innerHTML = "";
  stagebar.innerHTML = "";
  const filtering = !!(state.filter.q || state.filter.form);

  for (const col of state.columns) {
    const cards = visibleCards(col.id);
    const total = state.submissions.filter((s) => s.column_id === col.id).length;
    const count = filtering ? `${cards.length} de ${total}` : String(total);
    const section = h(`
      <section class="column" data-col="${col.id}" style="--c:var(--col-${col.color})" aria-labelledby="col-${col.id}">
        <header class="column__head">
          <span class="dot" aria-hidden="true"></span>
          <h2 class="column__name" id="col-${col.id}">${esc(col.name)}</h2>
          <span class="column__count" aria-label="${count} pedidos">${count}</span>
        </header>
        ${cards.length ? "" : `<p class="column__empty">${filtering ? "Nenhum resultado" : canDrag ? "Arraste pedidos para cá" : "Sem pedidos"}</p>`}
        <ul class="column__list" role="list">${cards.map((s) => cardHTML(s, col)).join("")}</ul>
      </section>`);
    board.append(section);

    const chip = h(`<button class="chip" type="button" data-col="${col.id}"><span class="dot" style="--c:var(--col-${col.color})"></span>${esc(col.name)}<span class="chip__count">${cards.length}</span></button>`);
    chip.addEventListener("click", () => section.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" }));
    stagebar.append(chip);
  }
  board.scrollLeft = scroll;

  board.querySelectorAll(".kcard").forEach((btn) => btn.addEventListener("click", () => openDetail(btn.closest("li").dataset.id, board, stagebar)));

  // Destaca no stagebar a coluna visível (mobile)
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting && en.intersectionRatio > 0.6) {
        stagebar.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-current", String(c.dataset.col === en.target.dataset.col)));
        stagebar.querySelector('[aria-current="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest" });
      }
    }
  }, { root: board, threshold: [0.6] });
  board.querySelectorAll(".column").forEach((c) => io.observe(c));

  if (canDrag) enableDrag(board, stagebar);
}

// ---------- Arrastar e soltar (desktop). No toque, use "Etapa" no detalhe do pedido.
function enableDrag(board, stagebar) {
  let dragId = null;
  const indicator = h('<li class="drop-indicator" aria-hidden="true"></li>');

  board.addEventListener("dragstart", (e) => {
    const li = e.target.closest("li[data-id]");
    if (!li) return;
    dragId = li.dataset.id;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragId);
    requestAnimationFrame(() => li.querySelector(".kcard").classList.add("is-dragging"));
  });
  board.addEventListener("dragend", () => {
    dragId = null;
    indicator.remove();
    board.querySelectorAll(".is-dragging").forEach((n) => n.classList.remove("is-dragging"));
    board.querySelectorAll(".is-over").forEach((n) => n.classList.remove("is-over"));
  });
  board.addEventListener("dragover", (e) => {
    if (!dragId) return;
    // Rolagem automática ao arrastar perto das bordas do quadro
    const r = board.getBoundingClientRect();
    const edge = 80;
    if (e.clientX > r.right - edge) board.scrollLeft += 16;
    else if (e.clientX < r.left + edge) board.scrollLeft -= 16;
    const col = e.target.closest(".column");
    if (!col) return;
    e.preventDefault();
    board.querySelectorAll(".is-over").forEach((n) => n !== col && n.classList.remove("is-over"));
    col.classList.add("is-over");
    const list = col.querySelector(".column__list");
    const items = [...list.querySelectorAll("li[data-id]")].filter((li) => li.dataset.id !== dragId);
    const after = items.find((li) => { const r = li.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    if (after) list.insertBefore(indicator, after); else list.append(indicator);
  });
  board.addEventListener("drop", (e) => {
    const col = e.target.closest(".column");
    if (!col || !dragId) return;
    e.preventDefault();
    const nextId = indicator.nextElementSibling?.dataset.id;
    const full = state.submissions.filter((s) => s.column_id === col.dataset.col && s.id !== dragId).sort((a, b) => a.position - b.position);
    const index = nextId ? full.findIndex((s) => s.id === nextId) : full.length;
    const id = dragId;
    indicator.remove();
    moveCard(id, col.dataset.col, index, board, stagebar);
  });
}

async function moveCard(id, columnId, index, board, stagebar) {
  const card = state.submissions.find((s) => s.id === id);
  if (!card) return;
  const from = card.column_id;
  const target = state.submissions.filter((s) => s.column_id === columnId && s.id !== id).sort((a, b) => a.position - b.position);
  target.splice(Math.max(0, Math.min(index, target.length)), 0, card);
  card.column_id = columnId;
  target.forEach((s, i) => (s.position = i));
  if (board) drawBoard(board, stagebar);
  try {
    await api(`/api/submissions/${id}/move`, { method: "POST", body: { column_id: columnId, index } });
    if (from !== columnId) toast(`Movido para “${state.columns.find((c) => c.id === columnId)?.name}”.`);
  } catch (e) {
    toast(e.message, { type: "error" });
    await loadBoard().catch(() => {});
    if (board) drawBoard(board, stagebar);
  }
}

// ---------- Detalhe do pedido
async function openDetail(id, board, stagebar) {
  const s = sheet({ title: "Pedido", body: '<div class="skeleton" style="height:240px"></div>', foot: "" });
  let data;
  try {
    data = await api(`/api/submissions/${id}`);
  } catch (e) {
    s.body.innerHTML = `<p class="field__error">${esc(e.message)}</p>`;
    return;
  }
  s.el.querySelector("#sheet-title").textContent = data.title;

  s.body.innerHTML = `
    <section class="detail-section">
      <p class="muted small">${esc(data.form_title)} · enviado em ${esc(fmtDateTime(data.created_at))}</p>
      <label class="sr-only" for="d-title">Título do pedido</label>
      <textarea class="input title-input" id="d-title" rows="1" maxlength="200">${esc(data.title)}</textarea>
      <div class="row row--wrap" style="margin-top:8px">
        <span class="badge">${icon("user", "icon icon--sm")}${esc(data.client_name)}</span>
        <a class="badge" href="mailto:${esc(data.client_email)}">${icon("mail", "icon icon--sm")}${esc(data.client_email)}</a>
      </div>
    </section>
    <section class="detail-section">
      <label class="field__label" for="d-stage">Etapa</label>
      <select class="select" id="d-stage">
        ${state.columns.map((c) => `<option value="${c.id}" ${c.id === data.column_id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
      </select>
    </section>
    <section class="detail-section">
      <h3>Briefing</h3>
      <dl class="kv">${data.answers.map((a) => answerHTML(a, data.files)).join("")}</dl>
    </section>
    <section class="detail-section">
      <div class="row"><label class="field__label" for="d-notes" style="margin:0">Notas internas</label><span class="spacer"></span><span class="xsmall muted" id="d-saved" aria-live="polite"></span></div>
      <p class="field__help" style="margin-top:4px">Visível só para a equipe.</p>
      <textarea class="textarea" id="d-notes" placeholder="Escopo combinado, valores, próximos passos…">${esc(data.notes)}</textarea>
    </section>`;

  s.foot.innerHTML = `
    <button class="btn btn--link btn--danger" type="button" data-del>${icon("trash", "icon icon--sm")}Excluir</button>
    <a class="btn btn--dark" href="mailto:${esc(data.client_email)}?subject=${encodeURIComponent(data.title)}">${icon("mail", "icon icon--sm")}Responder</a>`;

  const saved = s.body.querySelector("#d-saved");
  const patch = async (body) => {
    saved.textContent = "Salvando…";
    try {
      await api(`/api/submissions/${id}`, { method: "PATCH", body });
      Object.assign(state.submissions.find((x) => x.id === id) ?? {}, body);
      saved.textContent = "Salvo";
    } catch (e) { saved.textContent = ""; toast(e.message, { type: "error" }); }
  };

  const title = s.body.querySelector("#d-title");
  title.addEventListener("change", () => {
    if (!title.value.trim()) { title.value = data.title; return; }
    data.title = title.value.trim();
    s.el.querySelector("#sheet-title").textContent = data.title;
    patch({ title: data.title });
  });
  title.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); title.blur(); } });
  const grow = () => { title.style.height = "auto"; title.style.height = `${title.scrollHeight}px`; };
  title.addEventListener("input", grow);
  requestAnimationFrame(grow);

  s.body.querySelector("#d-notes").addEventListener("input", debounce((e) => patch({ notes: e.target.value }), 700));

  s.body.querySelector("#d-stage").addEventListener("change", (e) => {
    moveCard(id, e.target.value, 0, board, stagebar);
  });

  s.foot.querySelector("[data-del]").addEventListener("click", async () => {
    const ok = await confirmDialog({
      title: "Excluir pedido?",
      message: `“${data.title}” e as imagens enviadas serão apagados permanentemente.`,
      confirmLabel: "Excluir pedido",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/submissions/${id}`, { method: "DELETE" });
      state.submissions = state.submissions.filter((x) => x.id !== id);
      s.close();
      drawBoard(board, stagebar);
      toast("Pedido excluído.");
    } catch (e) { toast(e.message, { type: "error" }); }
  });
}

function answerHTML(a, files) {
  let value;
  const empty = a.value == null || a.value === "" || (Array.isArray(a.value) && !a.value.length);
  if (empty) value = '<dd class="empty">Sem resposta</dd>';
  else if (a.type === "images") {
    const byId = Object.fromEntries(files.map((f) => [f.id, f]));
    value = `<dd><div class="gallery">${a.value.map((fid) => byId[fid]
      ? `<a href="/files/${fid}" target="_blank" rel="noopener" aria-label="Abrir imagem ${esc(byId[fid].filename || "")} em nova aba"><img src="/files/${fid}" alt="${esc(byId[fid].filename || "Imagem de referência")}" loading="lazy"></a>`
      : "").join("")}</div></dd>`;
  } else if (a.type === "multiple_choice") value = `<dd class="tags">${a.value.map((v) => `<span class="badge">${esc(v)}</span>`).join("")}</dd>`;
  else if (a.type === "date") value = `<dd>${esc(fmtIsoDate(a.value))}</dd>`;
  else if (a.type === "url") value = `<dd><a href="${esc(a.value)}" target="_blank" rel="noopener noreferrer">${esc(a.value)}</a></dd>`;
  else if (a.type === "email") value = `<dd><a href="mailto:${esc(a.value)}">${esc(a.value)}</a></dd>`;
  else if (a.type === "long_text") value = `<dd>${linkify(esc(a.value))}</dd>`;
  else value = `<dd>${esc(a.value)}</dd>`;
  return `<div><dt>${esc(a.label)}</dt>${value}</div>`;
}

const linkify = (s) => s.replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);

// ============================================================ Formulários

const publicUrl = (slug) => `${location.origin}/f/${slug}`;

async function copyLink(slug) {
  try { await navigator.clipboard.writeText(publicUrl(slug)); toast("Link copiado."); }
  catch { prompt("Copie o link:", publicUrl(slug)); }
}

async function renderForms(main) {
  main.innerHTML = '<div class="skeleton" style="height:240px"></div>';
  let forms;
  try { forms = await api("/api/forms"); } catch (e) { return errorView(main, e, () => renderForms(main)); }
  main.innerHTML = `
    <div class="page-head">
      <div><h1>Formulários</h1><p class="muted">Monte as perguntas e envie o link para o cliente.</p></div>
      <span class="spacer"></span>
      <a class="btn btn--primary" href="#/forms/new">${icon("plus")}Novo formulário</a>
    </div>`;
  if (!forms.length) {
    main.append(h(`<div class="empty">${icon("form")}<h2>Nenhum formulário</h2><p>Crie seu primeiro briefing.</p><a class="btn btn--primary" href="#/forms/new">Criar formulário</a></div>`));
    return;
  }
  const grid = h('<div class="grid-cards"></div>');
  for (const f of forms) {
    const card = h(`
      <article class="form-card">
        <a class="form-card__cover" href="#/forms/${f.id}" aria-hidden="true" tabindex="-1">${icon("form")}</a>
        <div>
          <div class="row"><h2 class="form-card__title" style="font-size:var(--fs-md)"><a href="#/forms/${f.id}" style="text-decoration:none">${esc(f.title)}</a></h2>
            <span class="spacer"></span>${f.active ? '<span class="badge badge--success">Ativo</span>' : '<span class="badge badge--off">Inativo</span>'}</div>
          <p class="muted small">${f.question_count} perguntas · ${f.submission_count} pedidos</p>
          <p class="muted xsmall" style="overflow-wrap:anywhere">/f/${esc(f.slug)}</p>
        </div>
        <div class="form-card__actions">
          <a class="btn btn--outline btn--sm" href="#/forms/${f.id}">${icon("edit", "icon icon--sm")}Editar</a>
          <button class="btn btn--ghost btn--sm" type="button" data-copy>${icon("copy", "icon icon--sm")}Copiar link</button>
          <a class="btn btn--ghost btn--sm" href="/f/${esc(f.slug)}" target="_blank" rel="noopener">${icon("external", "icon icon--sm")}Abrir</a>
        </div>
      </article>`);
    card.querySelector("[data-copy]").onclick = () => copyLink(f.slug);
    grid.append(card);
  }
  main.append(grid);
}

const newQuestion = (type = "short_text") => ({
  id: crypto.randomUUID(),
  type,
  label: "",
  help: "",
  required: false,
  config: ["single_choice", "multiple_choice", "dropdown"].includes(type) ? { choices: ["Opção 1"] } : type === "images" ? { max_files: 5 } : {},
});

async function renderFormEditor(main, id) {
  main.innerHTML = '<div class="editor"><div class="skeleton" style="height:320px"></div></div>';
  let draft;
  try {
    draft = id
      ? await api(`/api/forms/${id}`)
      : { title: "", description: "", success_message: "Recebemos seu briefing! Entraremos em contato em breve.", active: true, questions: [newQuestion("long_text")] };
  } catch (e) { return errorView(main, e, () => renderFormEditor(main, id)); }

  let dirty = false;
  const markDirty = () => { dirty = true; };
  leaveGuard = (silent) => !dirty || (!silent && confirm("Há alterações não salvas. Sair mesmo assim?"));

  main.innerHTML = "";
  const view = h(`
    <div class="editor">
      <a class="btn btn--ghost btn--sm" href="#/forms" style="margin-left:-12px">${icon("left", "icon icon--sm")}Formulários</a>
      <h1 style="margin:8px 0 24px">${id ? "Editar formulário" : "Novo formulário"}</h1>
      <div class="card stack">
        <label class="field"><span class="field__label">Título <span class="req" aria-hidden="true">*</span></span>
          <input class="input" name="title" maxlength="200" required value="${esc(draft.title)}" placeholder="Ex.: Briefing de identidade visual"></label>
        <label class="field"><span class="field__label">Descrição</span>
          <textarea class="textarea" name="description" maxlength="2000" placeholder="Explique ao cliente o que esperar.">${esc(draft.description)}</textarea></label>
        <label class="field"><span class="field__label">Mensagem após o envio</span>
          <input class="input" name="success_message" maxlength="1000" value="${esc(draft.success_message)}"></label>
        ${id ? `<label class="field"><span class="field__label">Link público</span>
          <div class="row"><span class="muted small" style="white-space:nowrap">/f/</span><input class="input input--sm" name="slug" maxlength="40" value="${esc(draft.slug)}" pattern="[a-z0-9\\-]+"></div></label>` : ""}
        <label class="switch"><input type="checkbox" name="active" ${draft.active ? "checked" : ""}><span class="switch__track"></span><span>Aceitando respostas</span></label>
      </div>
      <div class="row" style="margin:32px 0 16px"><h2>Perguntas</h2><span class="spacer"></span><span class="muted small" data-qcount></span></div>
      <p class="muted small" style="margin:-8px 0 16px">Nome, e-mail e nome do pedido são pedidos automaticamente no início do formulário.</p>
      <ol class="stack" style="list-style:none;padding:0;margin:0" data-questions></ol>
      <button class="btn btn--outline btn--block" type="button" data-add style="margin-top:16px">${icon("plus")}Adicionar pergunta</button>
      ${id ? `<button class="btn btn--link btn--danger" type="button" data-delete style="margin-top:24px">${icon("trash", "icon icon--sm")}Excluir formulário</button>` : ""}
      <div class="editor-bar">
        ${id ? `<a class="btn btn--ghost btn--sm" href="/f/${esc(draft.slug)}" target="_blank" rel="noopener">${icon("external", "icon icon--sm")}Ver</a>` : ""}
        <span class="spacer"></span>
        <button class="btn btn--primary" type="button" data-save>Salvar</button>
      </div>
    </div>`);
  main.append(view);

  // Campos gerais
  view.querySelectorAll(".card [name]").forEach((input) => {
    input.addEventListener("input", () => {
      draft[input.name] = input.type === "checkbox" ? input.checked : input.value;
      markDirty();
    });
  });

  const list = view.querySelector("[data-questions]");

  function drawQuestions(focusIndex) {
    list.innerHTML = "";
    view.querySelector("[data-qcount]").textContent = `${draft.questions.length} ${draft.questions.length === 1 ? "pergunta" : "perguntas"}`;
    draft.questions.forEach((q, i) => list.append(questionCard(q, i)));
    if (focusIndex != null) list.children[focusIndex]?.querySelector("[data-label]")?.focus();
  }

  function questionCard(q, i) {
    const hasChoices = ["single_choice", "multiple_choice", "dropdown"].includes(q.type);
    const li = h(`
      <li class="card qcard">
        <div class="qcard__head">
          <span class="qcard__num">Pergunta ${i + 1}</span>
          <span class="spacer"></span>
          <label class="sr-only" for="qt-${q.id}">Tipo da pergunta ${i + 1}</label>
          <select class="select input--sm" id="qt-${q.id}" data-type style="width:auto;min-height:40px;font-size:var(--fs-sm)">
            ${Object.entries(QUESTION_TYPES).map(([v, l]) => `<option value="${v}" ${v === q.type ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        <div class="qcard__body">
          <label class="field"><span class="field__label">Pergunta</span>
            <input class="input" data-label maxlength="300" value="${esc(q.label)}" placeholder="Ex.: Qual é o objetivo do projeto?"></label>
          <label class="field"><span class="field__label">Texto de ajuda <span class="muted small">(opcional)</span></span>
            <input class="input input--sm" data-help maxlength="600" value="${esc(q.help)}"></label>
          ${hasChoices ? `<label class="field"><span class="field__label">Opções</span>
            <p class="field__help">Uma opção por linha.</p>
            <textarea class="textarea" data-choices rows="4">${esc((q.config.choices || []).join("\n"))}</textarea></label>` : ""}
          ${q.type === "images" ? `<label class="field"><span class="field__label">Máximo de imagens</span>
            <input class="input input--sm" type="number" inputmode="numeric" min="1" max="20" data-max value="${q.config.max_files ?? 5}" style="max-width:120px"></label>` : ""}
        </div>
        <div class="qcard__foot">
          <label class="switch"><input type="checkbox" data-required ${q.required ? "checked" : ""}><span class="switch__track"></span><span class="small">Obrigatória</span></label>
          <span class="spacer"></span>
          <button class="icon-btn" type="button" data-act="up" aria-label="Mover pergunta ${i + 1} para cima" ${i === 0 ? "disabled" : ""}>${icon("up")}</button>
          <button class="icon-btn" type="button" data-act="down" aria-label="Mover pergunta ${i + 1} para baixo" ${i === draft.questions.length - 1 ? "disabled" : ""}>${icon("down")}</button>
          <button class="icon-btn" type="button" data-act="dup" aria-label="Duplicar pergunta ${i + 1}">${icon("duplicate")}</button>
          <button class="icon-btn" type="button" data-act="del" aria-label="Excluir pergunta ${i + 1}">${icon("trash")}</button>
        </div>
      </li>`);

    li.querySelector("[data-label]").addEventListener("input", (e) => { q.label = e.target.value; markDirty(); });
    li.querySelector("[data-help]").addEventListener("input", (e) => { q.help = e.target.value; markDirty(); });
    li.querySelector("[data-required]").addEventListener("change", (e) => { q.required = e.target.checked; markDirty(); });
    li.querySelector("[data-choices]")?.addEventListener("input", (e) => {
      q.config.choices = e.target.value.split("\n").map((s) => s.trim()).filter(Boolean);
      markDirty();
    });
    li.querySelector("[data-max]")?.addEventListener("input", (e) => { q.config.max_files = Number(e.target.value) || 5; markDirty(); });
    li.querySelector("[data-type]").addEventListener("change", (e) => {
      const fresh = newQuestion(e.target.value);
      q.type = fresh.type;
      if (fresh.config.choices && !q.config.choices) q.config = fresh.config;
      else if (!fresh.config.choices) q.config = fresh.config;
      markDirty();
      drawQuestions();
      list.children[i].querySelector("[data-type]").focus();
    });
    li.querySelector(".qcard__foot").addEventListener("click", (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (!act) return;
      const qs = draft.questions;
      if (act === "up" && i > 0) [qs[i - 1], qs[i]] = [qs[i], qs[i - 1]];
      if (act === "down" && i < qs.length - 1) [qs[i + 1], qs[i]] = [qs[i], qs[i + 1]];
      if (act === "dup") qs.splice(i + 1, 0, { ...structuredClone(q), id: crypto.randomUUID() });
      if (act === "del") qs.splice(i, 1);
      markDirty();
      drawQuestions();
      const target = act === "up" ? i - 1 : act === "down" ? i + 1 : act === "dup" ? i + 1 : Math.min(i, qs.length - 1);
      const btn = list.children[target]?.querySelector(`[data-act="${act === "del" || act === "dup" ? "del" : act}"]:not(:disabled)`)
        ?? list.children[target]?.querySelector("[data-label]");
      btn?.focus();
    });
    return li;
  }

  drawQuestions();

  view.querySelector("[data-add]").addEventListener("click", () => {
    draft.questions.push(newQuestion());
    markDirty();
    drawQuestions(draft.questions.length - 1);
    list.lastElementChild.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  view.querySelector("[data-save]").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    if (!draft.title.trim()) { toast("Dê um título ao formulário.", { type: "error" }); view.querySelector('[name="title"]').focus(); return; }
    const blank = draft.questions.findIndex((q) => !q.label.trim());
    if (blank >= 0) { toast(`A pergunta ${blank + 1} está sem texto.`, { type: "error" }); list.children[blank].querySelector("[data-label]").focus(); return; }
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner" aria-label="Salvando"></span>';
    try {
      const saved = await api(id ? `/api/forms/${id}` : "/api/forms", { method: id ? "PUT" : "POST", body: draft });
      dirty = false;
      toast("Formulário salvo.");
      if (!id) { location.hash = `#/forms/${saved.id}`; return; }
      draft = saved;
      renderFormEditor(main, id);
    } catch (ex) {
      toast(ex.message, { type: "error" });
      btn.disabled = false;
      btn.textContent = "Salvar";
    }
  });

  view.querySelector("[data-delete]")?.addEventListener("click", async () => {
    const ok = await confirmDialog({
      title: "Excluir formulário?",
      message: "O link público deixará de funcionar. Formulários com pedidos não podem ser excluídos — desative-os.",
      confirmLabel: "Excluir formulário",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/forms/${id}`, { method: "DELETE" });
      dirty = false;
      toast("Formulário excluído.");
      location.hash = "#/forms";
    } catch (e) { toast(e.message, { type: "error" }); }
  });
}

// ============================================================ Etapas (colunas)

async function renderColumns(main) {
  main.innerHTML = '<div class="skeleton" style="height:320px;max-width:760px;margin:0 auto"></div>';
  let columns;
  try { columns = await api("/api/columns"); } catch (e) { return errorView(main, e, () => renderColumns(main)); }
  state.columns = columns;
  main.innerHTML = "";
  const view = h(`
    <div class="editor">
      <div class="page-head">
        <div><h1>Etapas do quadro</h1><p class="muted">Novos pedidos entram sempre na primeira etapa.</p></div>
        <span class="spacer"></span>
        <button class="btn btn--primary" type="button" data-add>${icon("plus")}Nova etapa</button>
      </div>
      <ol class="list" data-list></ol>
    </div>`);
  main.append(view);
  const list = view.querySelector("[data-list]");

  const draw = () => {
    list.innerHTML = columns.map((c, i) => `
      <li data-id="${c.id}">
        <span class="dot" style="--c:var(--col-${c.color})" aria-hidden="true"></span>
        <div class="grow"><div style="font-weight:600">${esc(c.name)}</div><div class="muted small">${c.card_count} ${c.card_count === 1 ? "pedido" : "pedidos"}${i === 0 ? " · entrada" : ""}</div></div>
        <button class="icon-btn" data-act="up" aria-label="Mover ${esc(c.name)} para cima" ${i === 0 ? "disabled" : ""}>${icon("up")}</button>
        <button class="icon-btn" data-act="down" aria-label="Mover ${esc(c.name)} para baixo" ${i === columns.length - 1 ? "disabled" : ""}>${icon("down")}</button>
        <button class="icon-btn" data-act="edit" aria-label="Editar ${esc(c.name)}">${icon("edit")}</button>
        <button class="icon-btn" data-act="del" aria-label="Excluir ${esc(c.name)}">${icon("trash")}</button>
      </li>`).join("");
  };
  draw();

  list.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const id = btn.closest("li").dataset.id;
    const i = columns.findIndex((c) => c.id === id);
    const act = btn.dataset.act;
    if (act === "up" || act === "down") {
      const j = act === "up" ? i - 1 : i + 1;
      [columns[i], columns[j]] = [columns[j], columns[i]];
      draw();
      list.querySelector(`[data-id="${id}"] [data-act="${act}"]:not(:disabled)`)?.focus()
        ?? list.querySelector(`[data-id="${id}"] [data-act="edit"]`).focus();
      try { await api("/api/columns/order", { method: "PUT", body: { order: columns.map((c) => c.id) } }); }
      catch (ex) { toast(ex.message, { type: "error" }); renderColumns(main); }
    }
    if (act === "edit") columnSheet(columns[i], () => renderColumns(main));
    if (act === "del") deleteColumn(columns[i], columns, () => renderColumns(main));
  });
  view.querySelector("[data-add]").addEventListener("click", () => columnSheet(null, () => renderColumns(main)));
}

function columnSheet(col, done) {
  const form = h(`
    <form class="stack" novalidate>
      <label class="field"><span class="field__label">Nome da etapa</span>
        <input class="input" name="name" maxlength="60" required value="${esc(col?.name ?? "")}" placeholder="Ex.: Em aprovação"></label>
      <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="field__label">Cor</legend>
        <div class="swatches">${Object.entries(COLUMN_COLORS).map(([v, l]) => `
          <label class="swatch"><input type="radio" name="color" value="${v}" ${v === (col?.color ?? "gray") ? "checked" : ""} aria-label="${l}"><span style="--c:var(--col-${v})"></span></label>`).join("")}
        </div></fieldset>
      <p class="field__error" role="alert"></p>
    </form>`);
  const s = sheet({
    title: col ? "Editar etapa" : "Nova etapa",
    compact: true,
    body: form,
    foot: `<button class="btn btn--link" type="button" data-cancel>Cancelar</button><button class="btn btn--dark" type="button" data-ok>Salvar</button>`,
  });
  form.name.focus();
  s.foot.querySelector("[data-cancel]").onclick = s.close;
  const submit = async () => {
    const name = form.name.value.trim();
    const err = form.querySelector(".field__error");
    if (!name) { err.textContent = "Dê um nome para a etapa."; form.name.setAttribute("aria-invalid", "true"); form.name.focus(); return; }
    const body = { name, color: form.color.value };
    try {
      await api(col ? `/api/columns/${col.id}` : "/api/columns", { method: col ? "PUT" : "POST", body });
      s.close();
      toast(col ? "Etapa atualizada." : "Etapa criada.");
      done();
    } catch (e) { err.textContent = e.message; }
  };
  s.foot.querySelector("[data-ok]").onclick = submit;
  form.addEventListener("submit", (e) => { e.preventDefault(); submit(); });
}

async function deleteColumn(col, columns, done) {
  if (columns.length <= 1) return toast("O quadro precisa de pelo menos uma etapa.", { type: "error" });
  if (!col.card_count) {
    const ok = await confirmDialog({ title: "Excluir etapa?", message: `A etapa “${col.name}” será removida do quadro.`, confirmLabel: "Excluir etapa", danger: true });
    if (!ok) return;
    try { await api(`/api/columns/${col.id}`, { method: "DELETE" }); toast("Etapa excluída."); done(); }
    catch (e) { toast(e.message, { type: "error" }); }
    return;
  }
  const others = columns.filter((c) => c.id !== col.id);
  const s = sheet({
    title: "Excluir etapa",
    compact: true,
    body: `<p class="muted" style="margin-bottom:16px">“${esc(col.name)}” tem ${col.card_count} ${col.card_count === 1 ? "pedido" : "pedidos"}. Para onde devem ir?</p>
      <fieldset class="choices" aria-label="Etapa de destino">${others.map((c, i) => `
        <label class="choice"><input type="radio" name="to" value="${c.id}" ${i === 0 ? "checked" : ""}><span class="dot" style="--c:var(--col-${c.color})"></span>${esc(c.name)}</label>`).join("")}
      </fieldset>`,
    foot: `<button class="btn btn--link" type="button" data-cancel>Cancelar</button><button class="btn btn--dark" type="button" data-ok>Mover e excluir</button>`,
  });
  s.foot.querySelector("[data-cancel]").onclick = s.close;
  s.foot.querySelector("[data-ok]").onclick = async () => {
    const to = s.body.querySelector("input[name=to]:checked").value;
    try {
      await api(`/api/columns/${col.id}?move_to=${encodeURIComponent(to)}`, { method: "DELETE" });
      s.close();
      toast("Etapa excluída e pedidos movidos.");
      done();
    } catch (e) { toast(e.message, { type: "error" }); }
  };
}

boot();
