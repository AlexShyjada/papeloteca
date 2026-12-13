// Tipos e constantes compartilhados entre a API (Worker) e o front-end (React).

export const QUESTION_TYPES = [
  "short_text",
  "long_text",
  "single_choice",
  "multiple_choice",
  "dropdown",
  "date",
  "number",
  "email",
  "phone",
  "url",
  "images",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const CHOICE_TYPES: readonly QuestionType[] = ["single_choice", "multiple_choice", "dropdown"];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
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

export const COLUMN_COLORS = ["gray", "blue", "teal", "green", "yellow", "orange", "red", "purple"] as const;
export type ColumnColor = (typeof COLUMN_COLORS)[number];

export const COLUMN_COLOR_LABELS: Record<ColumnColor, string> = {
  gray: "Cinza",
  blue: "Azul",
  teal: "Turquesa",
  green: "Verde",
  yellow: "Amarelo",
  orange: "Laranja",
  red: "Vermelho",
  purple: "Roxo",
};

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export interface QuestionConfig {
  choices?: string[];
  max_files?: number;
}

export interface Question {
  id: string;
  type: QuestionType;
  label: string;
  help: string;
  required: boolean;
  config: QuestionConfig;
}

export interface Form {
  id: string;
  slug: string;
  title: string;
  description: string;
  success_message: string;
  active: boolean;
  /** Imagem de capa e imagem final, do banco em src/shared/imageLibrary.ts */
  cover_image: string;
  end_image: string;
  created_at: number;
  updated_at: number;
}

export interface FormSummary extends Form {
  question_count: number;
  submission_count: number;
}

export interface FormWithQuestions extends Form {
  questions: Question[];
}

/** Corpo enviado pelo editor de formulário (POST/PUT /api/forms). */
export interface FormInput {
  title: string;
  description: string;
  success_message: string;
  active: boolean;
  slug?: string;
  cover_image?: string;
  end_image?: string;
  questions: Question[];
}

/** Etapas com comportamento especial no fluxo de orçamento. */
export type ColumnRole = "quote_review" | "approved" | "canceled";

export interface Column {
  id: string;
  name: string;
  color: ColumnColor;
  position: number;
  card_count: number;
  role: ColumnRole | null;
}

export type AnswerValue = string | number | string[] | null;

export interface Answer {
  question_id: string;
  label: string;
  type: QuestionType;
  value: AnswerValue;
}

export interface SubmissionSummary {
  id: string;
  form_id: string;
  form_title: string;
  column_id: string;
  position: number;
  title: string;
  client_name: string;
  client_email: string;
  notes: string;
  created_at: number;
  updated_at: number;
  image_count: number;
}

export interface UploadFile {
  id: string;
  content_type: string;
  size: number;
  filename: string;
}

export interface SubmissionDetail extends Omit<SubmissionSummary, "image_count"> {
  answers: Answer[];
  files: UploadFile[];
}

export interface PublicFormData {
  title: string;
  description: string;
  cover_image: string;
  end_image: string;
  questions: Question[];
  limits: { max_upload_bytes: number; image_types: string[] };
}

export interface PublicSubmissionInput {
  client_name: string;
  client_email: string;
  /** Opcional: sem ele, a API monta o título (tema/primeira resposta curta + nome do cliente). */
  title?: string;
  website?: string; // honeypot
  answers: Record<string, AnswerValue>;
}

export interface ApiErrorBody {
  error: string;
  details?: { fields?: Record<string, string>; needs_move?: boolean };
}

// ---------- Usuários do painel
export type UserRole = "admin" | "member";
export const USER_ROLE_LABELS: Record<UserRole, string> = { admin: "Administrador", member: "Membro" };

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  /** Senha temporária (criada ou resetada por um admin): precisa ser trocada no próximo acesso. */
  must_change_password: boolean;
  created_at: number;
}

/** Resposta ao criar um usuário ou resetar a senha: link de uso único (7 dias) para criar a senha. */
export interface InviteResult {
  user: User;
  link: string;
  /** true se o link foi enviado por e-mail (Brevo configurado). */
  emailed: boolean;
}

/** Dados públicos de um link de convite/redefinição válido. */
/** Resposta dos pedidos do Perfil: o link só volta quando não há envio de e-mail configurado. */
export interface LinkResult { emailed: boolean; link?: string }

export interface InviteInfo {
  name: string;
  email: string;
  kind: "invite" | "reset" | "password";
}

// ---------- Clientes
export interface Client {
  id: string;
  name: string;
  email: string;
  /** Só dígitos, com DDD (10 ou 11). */
  phone: string;
  /** Só dígitos (11) ou null. */
  cpf: string | null;
  notes: string;
  created_at: number;
  order_count: number;
  last_order_at: number | null;
  first_order_at: number | null;
}

export interface ClientOrder {
  id: string;
  title: string;
  form_title: string;
  column_name: string;
  column_color: ColumnColor;
  created_at: number;
}

export interface ClientDetail extends Client {
  orders: ClientOrder[];
}

/** Dias sem pedir a partir dos quais o cliente é considerado "sumido". */
export const CLIENT_INACTIVE_DAYS = 90;
/** Dias sem pedir a partir dos quais o cliente começa a "esfriar". */
export const CLIENT_COOLING_DAYS = 45;

export const onlyDigits = (s: string) => s.replace(/\D/g, "");

/** Telefone brasileiro com DDD: 10 (fixo) ou 11 dígitos (celular, começa com 9). */
export function isPhoneBR(s: string) {
  const d = onlyDigits(s);
  return /^[1-9]{2}9\d{8}$/.test(d) || /^[1-9]{2}[2-8]\d{7}$/.test(d);
}

/** CPF com dígitos verificadores válidos. */
export function isCPF(s: string) {
  const d = onlyDigits(s);
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  const check = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return (r === 10 ? 0 : r) === Number(d[len]);
  };
  return check(9) && check(10);
}

export function formatPhone(s: string) {
  const d = onlyDigits(s).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function formatCPF(s: string) {
  const d = onlyDigits(s).slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

// ---------- Estoque

export const STOCK_KINDS = ["supply", "durable"] as const;
export type StockKind = (typeof STOCK_KINDS)[number];

export const STOCK_KIND_LABELS: Record<StockKind, string> = {
  supply: "Insumo",
  durable: "Bem durável",
};

export interface StockItem {
  id: string;
  name: string;
  kind: StockKind;
  /** Insumo: quantidade total. Bem durável: unidades. */
  quantity: number;
  /** Insumo: quantos já foram usados. Bem durável: quantos usos já teve. */
  used: number;
  /** Insumo: valor do pacote. Bem durável: valor pago. Em centavos. */
  price_cents: number;
  /** Só bem durável: em quantos usos o item precisa se pagar. */
  payback_uses: number | null;
  has_photo: boolean;
  created_at: number;
  updated_at: number;
}

export interface StockItemInput {
  name: string;
  kind: StockKind;
  quantity: number;
  used: number;
  price_cents: number;
  payback_uses: number | null;
}

/** Contas do estoque (mesma regra na API e na tela). */
export function stockMetrics(i: Pick<StockItem, "kind" | "quantity" | "used" | "price_cents" | "payback_uses">) {
  if (i.kind === "supply") {
    const remaining = Math.max(i.quantity - i.used, 0);
    const ratio = i.quantity > 0 ? remaining / i.quantity : 0;
    return {
      /** Custo de cada unidade usada, em centavos. */
      unitCost: i.quantity > 0 ? i.price_cents / i.quantity : 0,
      remaining,
      /** 0–1: quanto ainda resta. */
      ratio,
      low: i.quantity > 0 && ratio <= 0.2,
      /** Valor do que ainda está no estoque, em centavos. */
      value: i.quantity > 0 ? (i.price_cents * remaining) / i.quantity : 0,
    };
  }
  const uses = Math.max(i.payback_uses ?? 0, 1);
  const paid = Math.min(i.used, uses);
  return {
    /** Quanto cobrar por uso para o item se pagar, em centavos. */
    unitCost: i.price_cents / uses,
    /** Usos que faltam para se pagar. */
    remaining: uses - paid,
    /** 0–1: quanto já se pagou. */
    ratio: paid / uses,
    low: false,
    /** Valor ainda não recuperado, em centavos. */
    value: (i.price_cents * (uses - paid)) / uses,
  };
}
