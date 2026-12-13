import type { Answer } from "../shared/types";
import type { Env } from "./env";

/**
 * Envio de e-mails transacionais pela API do Brevo (plano gratuito: 300 e-mails/dia).
 * Configuração (segredos do Worker):
 *   BREVO_API_KEY  — chave criada em Brevo → SMTP & API → API Keys
 *   EMAIL_FROM     — e-mail remetente verificado em Brevo → Senders (MAIL_FROM também é aceito)
 * Sem esses segredos, nada é enviado (sendEmail devolve false) e o sistema segue funcionando.
 */
const mailFrom = (env: Env) => env.EMAIL_FROM || env.MAIL_FROM;
export const emailConfigured = (env: Env) => !!(env.BREVO_API_KEY && mailFrom(env));

export async function sendEmail(env: Env, msg: { to: string; toName?: string; subject: string; html: string; text: string }) {
  if (!emailConfigured(env)) return false;
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY!, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: mailFrom(env), name: env.EMAIL_FROM_NAME || "Papeloteca" },
        to: [{ email: msg.to, ...(msg.toName ? { name: msg.toName } : {}) }],
        subject: msg.subject,
        htmlContent: msg.html,
        textContent: msg.text,
      }),
    });
    if (!res.ok) console.error("Brevo", res.status, await res.text());
    return res.ok;
  } catch (e) {
    console.error("Brevo", e);
    return false;
  }
}

// ---------- Modelos
// HTML de e-mail "à moda antiga" (tabelas, estilos inline, cores sólidas e JPG) para funcionar
// igual no Gmail, Outlook, Apple Mail e no celular. Identidade: papelaria criativa da Papeloteca.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const FONT = "'Nunito','Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const C = { pink: "#fd0256", pinkSoft: "#fe6799", strong: "#cb014b", plum: "#650122", wine: "#910836", blush: "#ffccdd", bg: "#fdeef4", paper: "#fffafc", line: "#ffe0ec", text: "#2b2024", muted: "#7a6670", purple: "#903cb4" };

/** Fita washi listrada feita de células (gradiente não funciona em vários clientes de e-mail). */
const washi = (a = C.pink, b = C.pinkSoft, h = 8) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${Array.from({ length: 30 }, (_, i) =>
    `<td height="${h}" style="height:${h}px;line-height:${h}px;font-size:0;background:${i % 2 ? b : a}">&nbsp;</td>`).join("")}</tr></table>`;

const button = (href: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0"><tr>
<td align="center" bgcolor="${C.strong}" style="border-radius:999px;background:${C.strong};box-shadow:0 4px 0 ${C.plum}">
<a href="${href}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:800;color:#ffffff;text-decoration:none;border-radius:999px;white-space:nowrap">${esc(label)}</a>
</td></tr></table>`;

function layout(o: { origin: string; title: string; preheader: string; hero?: string; heroAlt?: string; heroSquare?: boolean; body: string; footnote?: string }) {
  const hero = o.hero
    ? o.heroSquare
      ? `<tr><td align="center" style="padding:8px 32px 0"><img src="${o.hero}" width="260" height="260" alt="${esc(o.heroAlt ?? "")}" style="display:block;width:260px;max-width:70%;height:auto;border:0;border-radius:24px"></td></tr>`
      : `<tr><td style="padding:0"><img src="${o.hero}" width="600" alt="${esc(o.heroAlt ?? "")}" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>`
    : "";
  return `<!doctype html>
<html lang="pt-BR" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>${esc(o.title)}</title>
<style>@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:26px!important}}</style></head>
<body style="margin:0;padding:0;background:${C.bg};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg}">${esc(o.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.bg}" style="background:${C.bg}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:22px;overflow:hidden;border:1px solid ${C.line}">
<tr><td>${washi()}</td></tr>
<tr><td class="px" style="padding:24px 36px 18px">
  <img src="${o.origin}/brand/logo-email.png" alt="Papeloteca" height="40" style="display:block;height:40px;width:auto;border:0">
</td></tr>
${hero}
<tr><td class="px" style="padding:28px 36px 34px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.text}">${o.body}</td></tr>
<tr><td bgcolor="${C.paper}" style="background:${C.paper};border-top:1px dashed ${C.blush};padding:22px 36px;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.muted}" class="px">
  <span style="white-space:nowrap"><strong style="color:${C.wine}">Papeloteca</strong>&nbsp;<span style="color:${C.pink}">&#9829;</span></span>${o.footnote ? `<br>${o.footnote}` : ""}
</td></tr>
<tr><td>${washi(C.purple, "#c9a3dc", 6)}</td></tr>
</table>
</td></tr></table></body></html>`;
}

/** Coração colado à última palavra (&nbsp;) para nunca cair sozinho na linha de baixo. */
const HEART = `&nbsp;<span style="color:${C.pink}">&#9829;</span>`;
const h1 = (t: string) => `<h1 class="h1" style="margin:0 0 14px;font-family:${FONT};font-size:30px;line-height:1.2;font-weight:800;color:${C.plum};letter-spacing:-.4px">${t}</h1>`;

export function inviteEmail(origin: string, name: string, link: string, kind: "invite" | "reset") {
  const first = esc(name.trim().split(/\s+/)[0] ?? "");
  const isInvite = kind === "invite";
  const subject = isInvite ? `${name.trim().split(/\s+/)[0]}, seu acesso à Papeloteca chegou ♥` : "Crie sua nova senha da Papeloteca";
  const body = `${h1(isInvite ? `Boas-vindas, ${first}!${HEART}` : `Nova senha, ${first}`)}
<p style="margin:0">${isInvite ? "Seu acesso ao painel da Papeloteca está pronto. Crie sua senha para entrar." : "Seu acesso foi redefinido. Crie uma nova senha para entrar."}</p>
${button(link, isInvite ? "Criar minha senha" : "Criar nova senha")}
<p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:${C.muted}">O link vale por 7 dias. Botão não abriu? <a href="${link}" style="color:${C.strong};font-weight:700">Use este link</a>.</p>`;
  const html = layout({
    origin, title: subject, body,
    preheader: isInvite ? "Crie sua senha e entre no painel da Papeloteca." : "Crie uma nova senha para voltar a entrar.",
    hero: isInvite ? `${origin}/brand/email/banner-convite.jpg` : undefined, heroAlt: "Materiais de papelaria em tons de rosa",
    footnote: "Não esperava este e-mail? É só ignorar.",
  });
  const text = `${isInvite ? `Boas-vindas, ${name}!` : `Olá, ${name}!`}\n\n${isInvite ? "Seu acesso ao painel da Papeloteca está pronto." : "Seu acesso foi redefinido."} Crie sua senha neste link (vale por 7 dias):\n${link}\n\nPapeloteca`;
  return { subject, html, text };
}

function answerHtml(a: Answer) {
  if (a.value == null || a.value === "" || (Array.isArray(a.value) && !a.value.length)) return `<span style="color:${C.muted}">Não respondido</span>`;
  if (a.type === "images") return `${(a.value as string[]).length} imagem(ns) enviada(s) &#128444;`;
  if (Array.isArray(a.value)) {
    return a.value.map((v) => `<span style="display:inline-block;margin:2px 6px 2px 0;padding:3px 10px;border-radius:999px;background:${C.blush};color:${C.wine};font-size:13px;font-weight:700">${esc(String(v))}</span>`).join("");
  }
  if (a.type === "date" && typeof a.value === "string") return esc(a.value.split("-").reverse().join("/"));
  if (a.type === "url") return `<a href="${esc(String(a.value))}" style="color:${C.strong};word-break:break-all">${esc(String(a.value))}</a>`;
  return esc(String(a.value)).replace(/\n/g, "<br>");
}
const answerText = (a: Answer) =>
  a.value == null || a.value === "" ? "—" : a.type === "images" ? `${(a.value as string[]).length} imagem(ns)` : Array.isArray(a.value) ? a.value.join(", ") : String(a.value);

export function briefingCopyEmail(origin: string, p: { formTitle: string; clientName: string; orderTitle: string; message: string; answers: Answer[]; endImage: string; createdAt: number }) {
  const first = esc(p.clientName.trim().split(/\s+/)[0] ?? "");
  const subject = `Recebemos seu briefing ♥ ${p.orderTitle}`;
  const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Bahia" }).format(new Date(p.createdAt));
  const rows = p.answers.map((a, i) => `<tr><td style="padding:16px 0;border-top:1px dashed ${C.blush}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="34" valign="top"><span style="display:inline-block;width:26px;height:26px;line-height:26px;border-radius:999px;background:${C.pink};color:#fff;text-align:center;font-family:${FONT};font-size:12px;font-weight:800">${i + 1}</span></td>
<td valign="top" style="font-family:${FONT}"><div style="font-size:14px;font-weight:800;color:${C.wine};line-height:1.4">${esc(a.label)}</div>
<div style="margin-top:6px;font-size:15px;line-height:1.6;color:${C.text}">${answerHtml(a)}</div></td>
</tr></table></td></tr>`).join("");
  const body = `${h1(`Recebemos seu briefing, ${first}!${HEART}`)}
<p style="margin:0 0 24px">${esc(p.message || "Logo entraremos em contato.")}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-radius:18px;background:${C.paper};border:1px solid ${C.line}">
<tr><td style="padding:20px 22px 6px;font-family:${FONT}">
  <div style="font-size:20px;font-weight:800;color:${C.plum};line-height:1.3">${esc(p.orderTitle)}</div>
  <div style="margin-top:4px;font-size:13px;color:${C.muted}">${esc(p.formTitle)} &middot; enviado em ${date}</div>
</td></tr>
<tr><td style="padding:6px 22px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table></td></tr>
</table>
<p style="margin:20px 0 0;font-size:14px;color:${C.muted}">Quer ajustar algo? Responda este e-mail.</p>`;
  const html = layout({
    origin, title: subject, body, heroSquare: true,
    hero: `${origin}/brand/email/fim-${p.endImage}.jpg`, heroAlt: "",
    preheader: `Cópia do seu briefing "${p.orderTitle}". Logo a gente fala com você!`,
  });
  const text = `Recebemos seu briefing, ${p.clientName}!\n\n${p.message}\n\nPedido: ${p.orderTitle}\n${p.formTitle} · ${date}\n\n${p.answers.map((a, i) => `${i + 1}. ${a.label}\n${answerText(a)}`).join("\n\n")}\n\nQuer ajustar algo? Responda este e-mail.\nPapeloteca`;
  return { subject, html, text };
}

// ---------- Perfil: confirmações pedidas pelo próprio usuário
const small = (html: string) => `<p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:${C.muted}">${html}</p>`;
const firstName = (name: string) => esc(name.trim().split(/\s+/)[0] ?? "");

/** Link para criar uma nova senha (a atual continua valendo até a troca). */
export function passwordChangeEmail(origin: string, name: string, link: string) {
  const subject = "Troca de senha da Papeloteca";
  const body = `${h1(`Nova senha, ${firstName(name)}`)}
<p style="margin:0">Recebemos um pedido para trocar a sua senha. Toque no botão para criar a nova.</p>
${button(link, "Criar nova senha")}
${small(`O link vale por 1 hora. Botão não abriu? <a href="${link}" style="color:${C.strong};font-weight:700">Use este link</a>.`)}`;
  const html = layout({ origin, title: subject, body, preheader: "Crie sua nova senha. O link vale por 1 hora.", footnote: "Não foi você? Ignore: sua senha continua a mesma." });
  const text = `Olá, ${name}!\n\nPara trocar a sua senha da Papeloteca, abra este link (vale por 1 hora):\n${link}\n\nNão foi você? Ignore este e-mail.\nPapeloteca`;
  return { subject, html, text };
}

/** Confirmação do novo e-mail de acesso (enviada para o endereço novo). */
export function emailChangeEmail(origin: string, name: string, newEmail: string, link: string) {
  const subject = "Confirme seu novo e-mail na Papeloteca";
  const body = `${h1(`Confirme seu e-mail, ${firstName(name)}`)}
<p style="margin:0">Depois de confirmar, você entra no painel com <strong style="white-space:nowrap">${esc(newEmail)}</strong>.</p>
${button(link, "Confirmar e-mail")}
${small(`O link vale por 1 hora. Botão não abriu? <a href="${link}" style="color:${C.strong};font-weight:700">Use este link</a>.`)}`;
  const html = layout({ origin, title: subject, body, preheader: "Confirme o novo e-mail de acesso ao painel.", footnote: "Não pediu essa troca? É só ignorar." });
  const text = `Olá, ${name}!\n\nConfirme ${newEmail} como seu novo e-mail de acesso à Papeloteca (vale por 1 hora):\n${link}\n\nNão pediu essa troca? Ignore este e-mail.\nPapeloteca`;
  return { subject, html, text };
}

/** Aviso para o endereço antigo depois que o e-mail de acesso foi trocado. */
export function emailChangedNotice(origin: string, name: string, newEmail: string) {
  const subject = "Seu e-mail de acesso foi alterado";
  const body = `${h1(`E-mail alterado, ${firstName(name)}`)}
<p style="margin:0">A partir de agora você entra no painel da Papeloteca com <strong style="white-space:nowrap">${esc(newEmail)}</strong>.</p>`;
  const html = layout({ origin, title: subject, body, preheader: `Novo e-mail de acesso: ${newEmail}`, footnote: "Não foi você? Fale com quem administra o painel." });
  const text = `Olá, ${name}!\n\nSeu e-mail de acesso à Papeloteca agora é ${newEmail}.\nNão foi você? Fale com quem administra o painel.\nPapeloteca`;
  return { subject, html, text };
}

/** "Esqueci minha senha": link de 30 minutos para criar uma senha nova. */
export function passwordResetEmail(origin: string, name: string, link: string) {
  const subject = "Crie uma nova senha da Papeloteca";
  const body = `${h1(`Nova senha, ${firstName(name)}`)}
<p style="margin:0">Recebemos um pedido para redefinir a sua senha. Toque no botão para criar uma nova.</p>
${button(link, "Criar nova senha")}
${small(`O link vale por 30 minutos e só pode ser usado uma vez. Botão não abriu? <a href="${link}" style="color:${C.strong};font-weight:700">Use este link</a>.`)}`;
  const html = layout({ origin, title: subject, body, preheader: "Crie uma nova senha. O link vale por 30 minutos.", footnote: "Se não foi você, ignore este e-mail: sua senha continua a mesma." });
  const text = `Olá, ${name}!\n\nPara criar uma nova senha da Papeloteca, abra este link (vale por 30 minutos e só pode ser usado uma vez):\n${link}\n\nSe não foi você, ignore este e-mail: sua senha continua a mesma.\nPapeloteca`;
  return { subject, html, text };
}
