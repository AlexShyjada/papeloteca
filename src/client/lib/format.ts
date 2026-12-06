const dateFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" });
const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" });
const longDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" });
const rtf = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });

export const fmtDate = (ms: number) => dateFmt.format(new Date(ms));
export const fmtDateTime = (ms: number) => dateTimeFmt.format(new Date(ms));

/** "2027-02-15" → "15 de fevereiro de 2027" (sem problemas de fuso) */
export function fmtIsoDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return longDate.format(new Date(y, m - 1, d));
}

export function relTime(ms: number) {
  const diff = (Date.now() - ms) / 1000;
  if (diff < 60) return "agora";
  if (diff < 3600) return rtf.format(-Math.round(diff / 60), "minute");
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), "hour");
  if (diff < 86400 * 7) return rtf.format(-Math.round(diff / 86400), "day");
  return fmtDate(ms);
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
