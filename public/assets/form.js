import { api, h, esc, icon, LOGO } from "./ui.js";

const root = document.getElementById("app");
const slug = location.pathname.split("/").filter(Boolean)[1];
const uploads = new Map(); // questionId -> [{ key, file, preview, status, progress, id, error }]
let form;

// ---------------------------------------------------------------- compressão de imagem no navegador
// Reduz fotos de celular (frequentemente 5–12 MB) antes do upload: mais rápido no 4G e menos custo de R2.
const MAX_SIDE = 2400;
async function prepareImage(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return file; // GIF passa direto (animação)
  if (file.size < 1.5 * 1024 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
    const blob = await new Promise((r) => canvas.toBlob(r, type, 0.85));
    if (!blob || blob.size >= file.size || !["image/jpeg", "image/webp", "image/png"].includes(blob.type)) return file;
    const ext = blob.type.split("/")[1].replace("jpeg", "jpg");
    return new File([blob], file.name.replace(/\.\w+$/, "") + "." + ext, { type: blob.type });
  } catch {
    return file;
  }
}

function uploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/public/forms/${slug}/uploads`);
    xhr.setRequestHeader("content-type", file.type);
    xhr.setRequestHeader("x-filename", encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch {}
      xhr.status < 300 ? resolve(data) : reject(new Error(data.error || "Falha no envio."));
    };
    xhr.onerror = () => reject(new Error("Sem conexão. Tente novamente."));
    xhr.send(file);
  });
}

// ---------------------------------------------------------------- render

async function boot() {
  root.innerHTML = `<div class="public"><header class="public__top"><span class="logo">${LOGO}<span>papeloteca</span></span></header>
    <main class="public__main"><div class="skeleton" style="height:40px;width:70%"></div><div class="skeleton" style="height:200px;margin-top:24px"></div></main></div>`;
  try {
    form = await api(`/api/public/forms/${encodeURIComponent(slug || "")}`);
  } catch (e) {
    root.querySelector(".public__main").innerHTML = `<div class="empty">${icon("alert")}<h1 style="font-size:var(--fs-xl)">Formulário indisponível</h1><p>${esc(e.message)}</p></div>`;
    return;
  }
  document.title = form.title;
  render();
}

function questionHTML(q) {
  const id = `q-${q.id}`;
  const req = q.required ? ' <span class="req" aria-hidden="true">*</span>' : "";
  const describedBy = `${q.help ? `${id}-help ` : ""}${id}-error`;
  const reqAttr = q.required ? 'required aria-required="true"' : "";
  const help = q.help ? `<p class="field__help" id="${id}-help">${esc(q.help)}</p>` : "";
  const error = `<p class="field__error" id="${id}-error"></p>`;
  const input = (type, extra = "") =>
    `<input class="input" id="${id}" name="${q.id}" type="${type}" ${reqAttr} aria-describedby="${describedBy}" ${extra}>`;

  if (["single_choice", "multiple_choice"].includes(q.type)) {
    const t = q.type === "single_choice" ? "radio" : "checkbox";
    return `
      <fieldset class="public__q" data-q="${q.id}" aria-describedby="${describedBy}" style="border:0;padding:0;margin:0">
        <legend class="field__label">${esc(q.label)}${req}${q.type === "multiple_choice" ? ' <span class="muted small">(escolha quantas quiser)</span>' : ""}</legend>
        ${help}
        <div class="choices">${q.config.choices.map((c, i) => `
          <label class="choice"><input type="${t}" name="${q.id}" value="${esc(c)}" id="${id}-${i}">${esc(c)}</label>`).join("")}
        </div>
        ${error}
      </fieldset>`;
  }

  if (q.type === "images") {
    return `
      <div class="public__q" data-q="${q.id}">
        <span class="field__label" id="${id}-label">${esc(q.label)}${req}</span>
        ${help}
        <label class="dropzone" data-drop>
          <input type="file" id="${id}" accept="${form.limits.image_types.join(",")}" multiple aria-labelledby="${id}-label" aria-describedby="${describedBy} ${id}-limits">
          ${icon("upload", "icon icon--lg")}
          <span><strong>Escolher imagens</strong><span class="drop-hint"> ou arraste aqui</span></span>
          <span class="muted xsmall" id="${id}-limits">Até ${q.config.max_files} imagens · máx. 10 MB cada</span>
        </label>
        <ul class="thumbs" data-thumbs aria-label="Imagens enviadas"></ul>
        ${error}
      </div>`;
  }

  let control;
  switch (q.type) {
    case "long_text": control = `<textarea class="textarea" id="${id}" name="${q.id}" maxlength="10000" ${reqAttr} aria-describedby="${describedBy}"></textarea>`; break;
    case "dropdown": control = `<select class="select" id="${id}" name="${q.id}" ${reqAttr} aria-describedby="${describedBy}"><option value="">Selecione…</option>${q.config.choices.map((c) => `<option>${esc(c)}</option>`).join("")}</select>`; break;
    case "date": control = input("date"); break;
    case "number": control = input("number", 'inputmode="decimal" step="any"'); break;
    case "email": control = input("email", 'autocomplete="email" inputmode="email"'); break;
    case "phone": control = input("tel", 'autocomplete="tel" inputmode="tel"'); break;
    case "url": control = input("url", 'inputmode="url" placeholder="https://"'); break;
    default: control = input("text", 'maxlength="500"');
  }
  return `<div class="public__q" data-q="${q.id}"><label class="field__label" for="${id}">${esc(q.label)}${req}</label>${help}${control}${error}</div>`;
}

function render() {
  const main = root.querySelector(".public__main");
  main.innerHTML = "";
  const el = h(`
    <form novalidate>
      <div class="public__intro">
        <h1>${esc(form.title)}</h1>
        ${form.description ? `<p>${esc(form.description)}</p>` : ""}
        <p class="small muted" style="margin-top:16px"><span style="color:var(--brand)">*</span> Campos obrigatórios</p>
      </div>
      <div class="error-summary" role="alert" tabindex="-1" hidden>${icon("alert")}<div></div></div>

      <section class="public__section" aria-labelledby="sec-contato">
        <h2 class="public__section-title" id="sec-contato">Seus dados</h2>
        <div class="stack">
          <div class="public__q" data-q="client_name">
            <div class="float"><input class="input" id="client_name" name="client_name" placeholder=" " autocomplete="name" maxlength="120" required aria-describedby="client_name-error"><label for="client_name">Nome *</label></div>
            <p class="field__error" id="client_name-error"></p>
          </div>
          <div class="public__q" data-q="client_email">
            <div class="float"><input class="input" id="client_email" name="client_email" type="email" inputmode="email" placeholder=" " autocomplete="email" maxlength="200" required aria-describedby="client_email-error"><label for="client_email">E-mail *</label></div>
            <p class="field__error" id="client_email-error"></p>
          </div>
          <div class="public__q" data-q="title">
            <div class="float"><input class="input" id="title" name="title" placeholder=" " maxlength="200" required aria-describedby="title-error"><label for="title">Nome do pedido ou projeto *</label></div>
            <p class="field__error" id="title-error"></p>
          </div>
        </div>
      </section>

      ${form.questions.length ? `<section class="public__section" aria-labelledby="sec-briefing">
        <h2 class="public__section-title" id="sec-briefing">Briefing</h2>
        ${form.questions.map(questionHTML).join("")}
      </section>` : ""}

      <div class="honeypot" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>

      <div class="public__footer">
        <span class="small muted" data-status aria-live="polite"></span>
        <button class="btn btn--primary" type="submit">Enviar briefing</button>
      </div>
    </form>`);
  main.append(el);

  for (const q of form.questions.filter((q) => q.type === "images")) setupUploader(el, q);
  if (!matchMedia("(pointer: fine)").matches) el.querySelectorAll(".drop-hint").forEach((n) => n.remove());

  el.addEventListener("input", (e) => {
    const wrap = e.target.closest("[data-q]");
    if (wrap) setError(wrap.dataset.q, "");
  });
  el.addEventListener("submit", (e) => { e.preventDefault(); submit(el); });
}

// ---------------------------------------------------------------- uploader

function setupUploader(formEl, q) {
  const wrap = formEl.querySelector(`[data-q="${q.id}"]`);
  const input = wrap.querySelector("input[type=file]");
  const drop = wrap.querySelector("[data-drop]");
  const thumbs = wrap.querySelector("[data-thumbs]");
  const items = [];
  uploads.set(q.id, items);

  const draw = () => {
    thumbs.innerHTML = "";
    for (const it of items) {
      const li = h(`
        <li class="thumb">
          <img src="${it.preview}" alt="${esc(it.file.name)}">
          ${it.status === "uploading" ? `<div class="thumb__status"><span class="spinner" aria-label="Enviando ${esc(it.file.name)}"></span></div><div class="thumb__progress" style="width:${Math.round(it.progress * 100)}%"></div>` : ""}
          ${it.status === "error" ? `<div class="thumb__status thumb__status--error">${esc(it.error)}</div>` : ""}
          <button type="button" class="thumb__remove" aria-label="Remover ${esc(it.file.name)}">${icon("close", "icon icon--sm")}</button>
        </li>`);
      li.querySelector("button").onclick = () => {
        items.splice(items.indexOf(it), 1);
        URL.revokeObjectURL(it.preview);
        draw();
        input.focus();
      };
      thumbs.append(li);
    }
    drop.hidden = items.length >= q.config.max_files;
  };

  const add = async (files) => {
    setError(q.id, "");
    const room = q.config.max_files - items.length;
    const list = [...files];
    if (list.length > room) setError(q.id, `Você pode enviar no máximo ${q.config.max_files} imagens. ${list.length - room} não foram adicionadas.`);
    for (const original of list.slice(0, Math.max(room, 0))) {
      if (!form.limits.image_types.includes(original.type)) {
        setError(q.id, `“${original.name}” não é JPG, PNG, WebP ou GIF.`);
        continue;
      }
      const it = { file: original, preview: URL.createObjectURL(original), status: "uploading", progress: 0 };
      items.push(it);
      draw();
      (async () => {
        try {
          const file = await prepareImage(original);
          if (file.size > form.limits.max_upload_bytes) throw new Error("Maior que 10 MB");
          const res = await uploadFile(file, (p) => {
            it.progress = p;
            const bar = thumbs.children[items.indexOf(it)]?.querySelector(".thumb__progress");
            if (bar) bar.style.width = `${Math.round(p * 100)}%`;
          });
          it.id = res.id;
          it.status = "done";
        } catch (e) {
          it.status = "error";
          it.error = e.message;
        }
        if (items.includes(it)) draw();
        updateStatus(formEl);
      })();
    }
    updateStatus(formEl);
    input.value = "";
  };

  input.addEventListener("change", () => add(input.files));
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("is-over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("is-over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("is-over"); add(e.dataTransfer.files); });
}

const pendingUploads = () => [...uploads.values()].flat().filter((i) => i.status === "uploading").length;

function updateStatus(formEl) {
  const n = pendingUploads();
  formEl.querySelector("[data-status]").textContent = n ? `Enviando ${n} ${n === 1 ? "imagem" : "imagens"}…` : "";
}

// ---------------------------------------------------------------- envio

function setError(key, msg) {
  const wrap = document.querySelector(`[data-q="${CSS.escape(key)}"]`);
  if (!wrap) return;
  const err = wrap.querySelector(".field__error");
  if (err) err.innerHTML = msg ? `${icon("alert", "icon icon--sm")}<span>${esc(msg)}</span>` : "";
  wrap.querySelectorAll("input:not([type=file]), textarea, select").forEach((i) => {
    if (msg) i.setAttribute("aria-invalid", "true"); else i.removeAttribute("aria-invalid");
  });
}

function collect(formEl) {
  const fd = new FormData(formEl);
  const answers = {};
  for (const q of form.questions) {
    if (q.type === "images") answers[q.id] = (uploads.get(q.id) ?? []).filter((i) => i.status === "done").map((i) => i.id);
    else if (q.type === "multiple_choice") answers[q.id] = fd.getAll(q.id);
    else answers[q.id] = (fd.get(q.id) ?? "").toString().trim();
  }
  return {
    client_name: fd.get("client_name")?.toString().trim(),
    client_email: fd.get("client_email")?.toString().trim(),
    title: fd.get("title")?.toString().trim(),
    website: fd.get("website"),
    answers,
  };
}

function validate(data) {
  const errors = {};
  if (!data.client_name) errors.client_name = "Informe seu nome.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.client_email || "")) errors.client_email = "Informe um e-mail válido.";
  if (!data.title) errors.title = "Dê um nome para o pedido.";
  for (const q of form.questions) {
    const v = data.answers[q.id];
    const empty = v == null || v === "" || (Array.isArray(v) && !v.length);
    if (q.required && empty) errors[q.id] = q.type === "images" ? "Envie ao menos uma imagem." : "Resposta obrigatória.";
    if (!empty && q.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) errors[q.id] = "E-mail inválido.";
    if (!empty && q.type === "url" && !/^https?:\/\/\S+$/.test(v)) errors[q.id] = "Comece o link com https://";
    if (q.type === "images" && (uploads.get(q.id) ?? []).some((i) => i.status === "error")) errors[q.id] = "Remova as imagens com erro antes de enviar.";
  }
  return errors;
}

function showErrors(formEl, errors) {
  const keys = Object.keys(errors);
  for (const k of keys) setError(k, errors[k]);
  const summary = formEl.querySelector(".error-summary");
  summary.hidden = !keys.length;
  if (!keys.length) return;
  summary.querySelector("div").innerHTML = `<strong>${keys.length === 1 ? "1 campo precisa" : `${keys.length} campos precisam`} de atenção.</strong>`;
  const first = formEl.querySelector(`[data-q="${CSS.escape(keys[0])}"]`);
  first?.scrollIntoView({ behavior: "smooth", block: "center" });
  first?.querySelector("input:not([type=hidden]), textarea, select")?.focus({ preventScroll: true });
}

async function submit(formEl) {
  const btn = formEl.querySelector("button[type=submit]");
  if (pendingUploads()) {
    formEl.querySelector("[data-status]").textContent = "Aguarde as imagens terminarem de enviar.";
    return;
  }
  const data = collect(formEl);
  const errors = validate(data);
  formEl.querySelectorAll("[data-q]").forEach((w) => setError(w.dataset.q, ""));
  if (Object.keys(errors).length) return showErrors(formEl, errors);
  formEl.querySelector(".error-summary").hidden = true;

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>Enviando…</span>';
  try {
    const res = await api(`/api/public/forms/${slug}/submissions`, { method: "POST", body: data });
    const main = root.querySelector(".public__main");
    main.innerHTML = `
      <div class="success" role="status">
        <div class="success__icon">${icon("check")}</div>
        <h1>Briefing enviado</h1>
        <p>${esc(res.message)}</p>
      </div>`;
    main.querySelector("h1").setAttribute("tabindex", "-1");
    main.querySelector("h1").focus();
    window.scrollTo({ top: 0 });
  } catch (e) {
    btn.disabled = false;
    btn.textContent = "Enviar briefing";
    if (e.details?.fields) showErrors(formEl, e.details.fields);
    else {
      const summary = formEl.querySelector(".error-summary");
      summary.hidden = false;
      summary.querySelector("div").textContent = e.message;
      summary.focus();
    }
  }
}

boot();
