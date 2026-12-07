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

export interface Column {
  id: string;
  name: string;
  color: ColumnColor;
  position: number;
  card_count: number;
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
  title: string;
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

/** Resposta ao criar um usuário ou resetar a senha: a senha temporária aparece uma única vez. */
export interface TemporaryPasswordResult {
  user: User;
  temporary_password: string;
}
