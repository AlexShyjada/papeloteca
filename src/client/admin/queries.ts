import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Column, ColumnColor, FormInput, FormSummary, FormWithQuestions, InviteResult, LinkResult, StockItem, StockItemInput, SubmissionDetail, SubmissionSummary, User, UserRole } from "../../shared/types";
import { ApiError, api } from "../lib/api";
import { prepareImage } from "../lib/image";

export const qk = {
  me: ["me"] as const,
  columns: ["columns"] as const,
  submissions: ["submissions"] as const,
  submission: (id: string) => ["submissions", id] as const,
  forms: ["forms"] as const,
  form: (id: string) => ["forms", id] as const,
  users: ["users"] as const,
  stock: ["stock"] as const,
};

/** Troca de sessão: apaga os dados do usuário anterior sem desmontar a consulta "me" observada pelo AuthGate. */
export function setSession(qc: ReturnType<typeof useQueryClient>, user: User | null) {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== qk.me[0] });
  qc.setQueryData(qk.me, user);
}

/** Usuário logado (o AuthGate garante que existe dentro do painel). */
export const useMe = () => useQuery<User | null>({ queryKey: qk.me, queryFn: skipToken }).data!;

// ---------- Perfil (o próprio usuário)
export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api<{ user: User }>("/api/auth/profile", { method: "PATCH", body: { name } }),
    onSuccess: ({ user }) => { qc.setQueryData(qk.me, user); qc.invalidateQueries({ queryKey: qk.users }); },
  });
}
export const usePasswordLink = () => useMutation({ mutationFn: () => api<LinkResult>("/api/auth/password-link", { method: "POST" }) });
export const useEmailChange = () =>
  useMutation({ mutationFn: (body: { email: string; password: string }) => api<LinkResult>("/api/auth/email", { method: "POST", body }) });

// ---------- Usuários (só admin)
export const useUsers = () => useQuery({ queryKey: qk.users, queryFn: () => api<User[]>("/api/users") });
export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; email: string; role: UserRole }) => api<InviteResult>("/api/users", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.users }),
  });
}
export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; role?: UserRole }) => api<User>(`/api/users/${id}`, { method: "PATCH", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.users }),
  });
}
export function useResetPassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, kind }: { id: string; kind: "reset" | "resend" }) =>
      api<InviteResult>(`/api/users/${id}/${kind === "reset" ? "reset-password" : "resend-invite"}`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.users }),
  });
}
export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/users/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.users }),
  });
}

export const useColumns = () => useQuery({ queryKey: qk.columns, queryFn: () => api<Column[]>("/api/columns") });
export const useSubmissions = () => useQuery({ queryKey: qk.submissions, queryFn: () => api<SubmissionSummary[]>("/api/submissions") });
export const useForms = () => useQuery({ queryKey: qk.forms, queryFn: () => api<FormSummary[]>("/api/forms") });
export const useForm = (id?: string) =>
  useQuery({ queryKey: qk.form(id ?? "new"), queryFn: () => api<FormWithQuestions>(`/api/forms/${id}`), enabled: !!id, staleTime: Infinity });
export const useSubmission = (id: string) =>
  useQuery({ queryKey: qk.submission(id), queryFn: () => api<SubmissionDetail>(`/api/submissions/${id}`) });

/** Coloca o pedido na etapa/posição indicada e renumera a etapa de destino (mesma regra da API). */
export function applyMove(list: SubmissionSummary[], id: string, columnId: string, index: number) {
  const card = list.find((s) => s.id === id);
  if (!card) return list;
  const target = list.filter((s) => s.column_id === columnId && s.id !== id).sort((a, b) => a.position - b.position);
  const moved = { ...card, column_id: columnId };
  target.splice(Math.min(index, target.length), 0, moved);
  const positions = new Map(target.map((s, i) => [s.id, i]));
  return list.map((s) => (s.id === id ? { ...moved, position: positions.get(id)! } : positions.has(s.id) ? { ...s, position: positions.get(s.id)! } : s));
}

/** Índice atual do pedido dentro da própria etapa (para o "Desfazer"). */
export function currentIndex(list: SubmissionSummary[], id: string) {
  const card = list.find((s) => s.id === id);
  if (!card) return 0;
  return list.filter((s) => s.column_id === card.column_id).sort((a, b) => a.position - b.position).findIndex((s) => s.id === id);
}

type MoveVars = { id: string; column_id: string; index: number };

export function useMoveSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: MoveVars) => api(`/api/submissions/${id}/move`, { method: "POST", body }),
    // Atualização otimista: o card muda de lugar na hora; em caso de erro, volta.
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: qk.submissions });
      const previous = qc.getQueryData<SubmissionSummary[]>(qk.submissions);
      if (previous) qc.setQueryData(qk.submissions, applyMove(previous, v.id, v.column_id, v.index));
      qc.setQueryData<SubmissionDetail>(qk.submission(v.id), (d) => (d ? { ...d, column_id: v.column_id } : d));
      return { previous };
    },
    onError: (_e, _v, ctx) => ctx?.previous && qc.setQueryData(qk.submissions, ctx.previous),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.submissions });
      qc.invalidateQueries({ queryKey: qk.columns });
    },
  });
}

export function usePatchSubmission(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { title?: string; notes?: string }) => api<SubmissionDetail>(`/api/submissions/${id}`, { method: "PATCH", body }),
    onSuccess: (data) => {
      qc.setQueryData(qk.submission(id), data);
      qc.setQueryData<SubmissionSummary[]>(qk.submissions, (l) => l?.map((s) => (s.id === id ? { ...s, title: data.title, notes: data.notes } : s)));
    },
  });
}

export function useDeleteSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/submissions/${id}`, { method: "DELETE" }),
    onSuccess: (_d, id) => {
      qc.setQueryData<SubmissionSummary[]>(qk.submissions, (l) => l?.filter((s) => s.id !== id));
      qc.removeQueries({ queryKey: qk.submission(id) });
      qc.invalidateQueries({ queryKey: qk.columns });
      qc.invalidateQueries({ queryKey: qk.forms });
    },
  });
}

export function useSaveForm(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: FormInput) => api<FormWithQuestions>(id ? `/api/forms/${id}` : "/api/forms", { method: id ? "PUT" : "POST", body }),
    onSuccess: (data) => {
      qc.setQueryData(qk.form(data.id), data);
      qc.invalidateQueries({ queryKey: qk.forms, exact: true });
    },
  });
}

export function useDeleteForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/forms/${id}`, { method: "DELETE" }),
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: qk.form(id) });
      qc.invalidateQueries({ queryKey: qk.forms, exact: true });
    },
  });
}

export function useSaveColumn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id?: string; name: string; color: ColumnColor }) =>
      api(id ? `/api/columns/${id}` : "/api/columns", { method: id ? "PUT" : "POST", body }),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.columns }),
  });
}

export function useReorderColumns() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (order: string[]) => api("/api/columns/order", { method: "PUT", body: { order } }),
    onMutate: async (order) => {
      await qc.cancelQueries({ queryKey: qk.columns });
      const previous = qc.getQueryData<Column[]>(qk.columns);
      if (previous) {
        const byId = new Map(previous.map((c) => [c.id, c]));
        qc.setQueryData(qk.columns, order.map((id, i) => ({ ...byId.get(id)!, position: i })));
      }
      return { previous };
    },
    onError: (_e, _v, ctx) => ctx?.previous && qc.setQueryData(qk.columns, ctx.previous),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.columns }),
  });
}

export function useDeleteColumn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, moveTo }: { id: string; moveTo?: string }) =>
      api(`/api/columns/${id}${moveTo ? `?move_to=${encodeURIComponent(moveTo)}` : ""}`, { method: "DELETE" }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.columns });
      qc.invalidateQueries({ queryKey: qk.submissions });
    },
  });
}

// ---------- Clientes
export const qkClients = { list: ["clients"] as const, one: (id: string) => ["clients", id] as const };
export const useClients = () => useQuery({ queryKey: qkClients.list, queryFn: () => api<import("../../shared/types").Client[]>("/api/clients") });
export const useClient = (id: string) =>
  useQuery({ queryKey: qkClients.one(id), queryFn: () => api<import("../../shared/types").ClientDetail>(`/api/clients/${id}`) });
export function useUpdateClient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; phone?: string; cpf?: string; notes?: string }) =>
      api<import("../../shared/types").ClientDetail>(`/api/clients/${id}`, { method: "PATCH", body }),
    onSuccess: (data) => { qc.setQueryData(qkClients.one(data.id), data); qc.invalidateQueries({ queryKey: qkClients.list, exact: true }); },
  });
}

// ---------- Estoque

export const useStock = () => useQuery({ queryKey: qk.stock, queryFn: () => api<StockItem[]>("/api/stock") });

/** URL da foto do item; muda quando o item é salvo (cache longo no navegador). */
export const stockPhotoUrl = (i: StockItem) => (i.has_photo ? `/api/stock/${i.id}/photo?v=${i.updated_at}` : null);

const upsertStock = (qc: ReturnType<typeof useQueryClient>, item: StockItem) =>
  qc.setQueryData<StockItem[]>(qk.stock, (l) => {
    if (!l) return l;
    const next = l.some((x) => x.id === item.id) ? l.map((x) => (x.id === item.id ? item : x)) : [...l, item];
    return next.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  });

async function sendPhoto(id: string, file: File) {
  const img = await prepareImage(file);
  let res: Response;
  try {
    res = await fetch(`/api/stock/${id}/photo`, { method: "PUT", credentials: "same-origin", headers: { "content-type": img.type }, body: img });
  } catch {
    throw new ApiError(0, "Sem conexão com a internet.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || "Não foi possível enviar a foto.");
  return data as StockItem;
}

type SaveStockVars = { id?: string; input: StockItemInput; photo?: File | null; removePhoto?: boolean };

/** Salva o item e, em seguida, a foto (nova ou removida). Se só a foto falhar, o item já fica salvo. */
export function useSaveStockItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input, photo, removePhoto }: SaveStockVars) => {
      let item = await api<StockItem>(id ? `/api/stock/${id}` : "/api/stock", { method: id ? "PUT" : "POST", body: input });
      upsertStock(qc, item);
      if (photo) item = await sendPhoto(item.id, photo).catch((e) => { throw Object.assign(e, { savedItem: item }); });
      else if (removePhoto && item.has_photo) item = await api<StockItem>(`/api/stock/${item.id}/photo`, { method: "DELETE" });
      return item;
    },
    onSuccess: (item) => upsertStock(qc, item),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.stock }),
  });
}

export function useStockUse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, delta }: { id: string; delta: number }) => api<StockItem>(`/api/stock/${id}/use`, { method: "POST", body: { delta } }),
    onSuccess: (item) => upsertStock(qc, item),
  });
}

export function useDeleteStockItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/stock/${id}`, { method: "DELETE" }),
    onSuccess: (_d, id) => qc.setQueryData<StockItem[]>(qk.stock, (l) => l?.filter((x) => x.id !== id)),
  });
}
