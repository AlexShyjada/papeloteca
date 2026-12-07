import { CHOICE_TYPES, type Question, type QuestionType } from "../../../shared/types";
import type { IconName } from "../../ui/Icon";

/** Tipos de pergunta agrupados para o seletor visual do editor. */
export const TYPE_META: Record<QuestionType, { label: string; hint: string; icon: IconName }> = {
  short_text: { label: "Resposta curta", hint: "Uma linha de texto", icon: "text" },
  long_text: { label: "Parágrafo", hint: "Texto longo", icon: "paragraph" },
  single_choice: { label: "Uma opção", hint: "Escolhe só uma", icon: "radio" },
  multiple_choice: { label: "Várias opções", hint: "Marca quantas quiser", icon: "checkbox" },
  dropdown: { label: "Lista suspensa", hint: "Uma opção, em lista", icon: "select" },
  date: { label: "Data", hint: "Calendário", icon: "calendar" },
  number: { label: "Número", hint: "Só números", icon: "hash" },
  email: { label: "E-mail", hint: "Valida o formato", icon: "mail" },
  phone: { label: "Telefone", hint: "Com DDD", icon: "phone" },
  url: { label: "Link", hint: "Site ou referência", icon: "link" },
  images: { label: "Imagens", hint: "Upload de arquivos", icon: "image" },
};

export const TYPE_GROUPS: { title: string; types: QuestionType[] }[] = [
  { title: "Texto", types: ["short_text", "long_text"] },
  { title: "Escolha", types: ["single_choice", "multiple_choice", "dropdown"] },
  { title: "Dados", types: ["date", "number", "email", "phone", "url"] },
  { title: "Arquivos", types: ["images"] },
];

/** Troca o tipo mantendo as opções quando os dois tipos são de escolha. */
export function withType(q: Question, type: QuestionType): Question {
  if (type === q.type) return q;
  const keep = CHOICE_TYPES.includes(type) && q.config.choices?.length;
  return { ...q, type, config: keep ? { choices: q.config.choices } : blankQuestion(type).config };
}

export const blankQuestion = (type: QuestionType = "short_text"): Question => ({
  id: crypto.randomUUID(),
  type,
  label: "",
  help: "",
  required: false,
  config: CHOICE_TYPES.includes(type) ? { choices: ["Opção 1", "Opção 2"] } : type === "images" ? { max_files: 5 } : {},
});
