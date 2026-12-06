import type { Answer, Form, Question, QuestionType, SubmissionDetail, SubmissionSummary } from "../shared/types";
import type { Env } from "./env";

export type FormRow = Omit<Form, "active"> & { active: number };
type QuestionRow = { id: string; form_id: string; position: number; type: QuestionType; label: string; help: string; required: number; config: string };

export const mapForm = (f: FormRow): Form => ({ ...f, active: !!f.active });

const mapQuestion = (q: QuestionRow): Question => ({
  id: q.id,
  type: q.type,
  label: q.label,
  help: q.help,
  required: !!q.required,
  config: JSON.parse(q.config || "{}"),
});

export async function getQuestions(env: Env, formId: string) {
  const { results } = await env.DB.prepare("SELECT * FROM questions WHERE form_id = ? ORDER BY position").bind(formId).all<QuestionRow>();
  return results.map(mapQuestion);
}

type SubmissionRow = Omit<SubmissionSummary, "image_count"> & { answers?: string; image_count?: number };

export function mapSubmissionSummary(s: SubmissionRow): SubmissionSummary {
  return {
    id: s.id,
    form_id: s.form_id,
    form_title: s.form_title,
    column_id: s.column_id,
    position: s.position,
    title: s.title,
    client_name: s.client_name,
    client_email: s.client_email,
    notes: s.notes,
    created_at: s.created_at,
    updated_at: s.updated_at,
    image_count: s.image_count ?? 0,
  };
}

export async function getSubmissionDetail(env: Env, id: string): Promise<SubmissionDetail | null> {
  const s = await env.DB.prepare(
    "SELECT s.*, f.title AS form_title FROM submissions s JOIN forms f ON f.id = s.form_id WHERE s.id = ?"
  ).bind(id).first<SubmissionRow>();
  if (!s) return null;
  const { results: files } = await env.DB.prepare(
    "SELECT id, content_type, size, filename FROM uploads WHERE submission_id = ? ORDER BY created_at"
  ).bind(id).all<SubmissionDetail["files"][number]>();
  const { image_count: _ignored, ...summary } = mapSubmissionSummary(s);
  return { ...summary, answers: JSON.parse(s.answers ?? "[]") as Answer[], files };
}
