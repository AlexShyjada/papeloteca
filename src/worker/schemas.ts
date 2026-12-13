import { z } from "zod";
import { CHOICE_TYPES, COLUMN_COLORS, QUESTION_TYPES, STOCK_KINDS } from "../shared/types";
import { COVER_IDS, DEFAULT_COVER, DEFAULT_END, END_IDS } from "../shared/imageLibrary";

const text = (max: number) => z.string().trim().max(max);

const email = z.string().trim().toLowerCase().max(200).pipe(z.email("Digite um e-mail válido."));
const role = z.enum(["admin", "member"]);

export const clientPatchSchema = z.object({
  name: text(120).min(1, "Informe o nome.").optional(),
  phone: text(30).optional(),
  cpf: text(20).optional(),
  notes: text(4000).optional(),
});

/** Regra única de senha nova: pelo menos 10 caracteres (uma frase fácil de lembrar funciona bem). */
const newPassword = z.string().min(10, "A senha precisa ter pelo menos 10 caracteres.").max(200, "Senha longa demais.");
export const acceptInviteSchema = z.object({ password: newPassword });
export const forgotSchema = z.object({ email });
export const resetTokenSchema = z.object({ token: z.string().min(20).max(100) });
export const resetPasswordSchema = z.object({ token: z.string().min(20).max(100), password: newPassword });

export const loginSchema = z.object({ email, password: z.string().min(1, "Digite a senha.").max(200) });
export const userCreateSchema = z.object({ name: text(80).min(1, "Digite o nome."), email, role });
export const userUpdateSchema = z.object({ name: text(80).min(1, "Digite o nome.").optional(), role: role.optional() });
export const profileSchema = z.object({ name: text(80).min(1, "Digite o nome.") });
export const emailChangeSchema = z.object({ email, password: z.string().min(1, "Digite a sua senha.").max(200) });
export const changePasswordSchema = z.object({
  current: z.string().min(1, "Digite a senha atual."),
  next: newPassword,
});

export const questionSchema = z
  .object({
    id: z.string().regex(/^[\w-]{1,64}$/).optional(),
    type: z.enum(QUESTION_TYPES),
    label: text(300).min(1, "toda pergunta precisa de um texto."),
    help: text(600).default(""),
    required: z.boolean().default(false),
    config: z
      .object({
        choices: z.array(text(200)).max(50).optional(),
        max_files: z.coerce.number().int().optional(),
      })
      .default({}),
  })
  .transform((q, ctx) => {
    const config: { choices?: string[]; max_files?: number } = {};
    if (CHOICE_TYPES.includes(q.type)) {
      const choices = [...new Set((q.config.choices ?? []).filter(Boolean))];
      if (!choices.length) {
        ctx.addIssue({ code: "custom", message: `“${q.label}” precisa de ao menos uma opção.` });
        return z.NEVER;
      }
      config.choices = choices;
    }
    if (q.type === "images") config.max_files = Math.min(Math.max(q.config.max_files ?? 5, 1), 20);
    return { id: q.id ?? crypto.randomUUID(), type: q.type, label: q.label, help: q.help, required: q.required, config };
  });

export const formSchema = z.object({
  title: text(200).min(1, "Dê um título ao formulário."),
  description: text(2000).default(""),
  success_message: text(1000).default(""),
  active: z.boolean().default(true),
  slug: text(40).optional(),
  cover_image: z.enum(COVER_IDS).catch(DEFAULT_COVER).default(DEFAULT_COVER),
  end_image: z.enum(END_IDS).catch(DEFAULT_END).default(DEFAULT_END),
  questions: z.array(questionSchema).max(100, "Máximo de 100 perguntas.").default([]),
});

export const columnSchema = z.object({
  name: text(60).min(1, "Dê um nome para a etapa."),
  color: z.enum(COLUMN_COLORS).catch("gray"),
});

export const columnOrderSchema = z.object({ order: z.array(z.string()).max(200) });

export const moveSchema = z.object({
  column_id: z.string().min(1),
  index: z.number().int().min(0),
});

export const patchSubmissionSchema = z
  .object({
    title: text(200).min(1, "O título não pode ficar vazio.").optional(),
    notes: text(20000).optional(),
  })
  .refine((o) => o.title !== undefined || o.notes !== undefined, "Nada para atualizar.");

export const publicSubmissionSchema = z.object({
  client_name: text(120).default(""),
  client_email: text(200).default(""),
  client_phone: text(30).default(""),
  client_cpf: text(20).default(""),
  title: text(200).default(""),
  website: z.string().optional(),
  answers: z.record(z.string(), z.unknown()).default({}),
});

const count = (label: string) =>
  z.coerce.number({ error: `${label}: informe um número.` }).int(`${label}: use um número inteiro.`).min(0, `${label} não pode ser negativo.`).max(10_000_000);

export const stockItemSchema = z
  .object({
    name: text(120).min(1, "Informe o nome do item."),
    kind: z.enum(STOCK_KINDS, { error: "Escolha entre insumo e bem durável." }),
    quantity: count("Quantidade"),
    used: count("Usados"),
    price_cents: count("Valor"),
    payback_uses: z.coerce.number().int().min(1, "Em quantos usos o item se paga? Use 1 ou mais.").max(10_000_000).nullable().default(null),
  })
  .transform((o, ctx) => {
    if (o.kind === "supply") {
      if (o.quantity < 1) ctx.addIssue({ code: "custom", message: "Informe a quantidade total do pacote." });
      if (o.used > o.quantity) ctx.addIssue({ code: "custom", message: "Usados não pode passar da quantidade total." });
      return { ...o, payback_uses: null };
    }
    if (o.quantity < 1) ctx.addIssue({ code: "custom", message: "Informe a quantidade (1 ou mais)." });
    if (o.payback_uses == null) ctx.addIssue({ code: "custom", message: "Informe em quantos usos o item precisa se pagar." });
    return o;
  });

export const stockUseSchema = z.object({ delta: z.number().int().min(-1000).max(1000) });
