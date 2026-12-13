import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { User } from "../../shared/types";
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useParams } from "react-router";
import { ApiError, api } from "../lib/api";
import { ToastProvider } from "../ui/Toast";
import { ConfirmProvider } from "../ui/Confirm";
import { ErrorState } from "../ui/Feedback";
import { Spinner } from "../ui/Button";
import { qk, setSession, useMe } from "./queries";
import { AcceptInvitePage, ConfirmEmailPage, ForcePasswordPage, ForgotPasswordPage, LoginPage, ResetPasswordPage } from "./LoginPage";
import { ProfilePage } from "./ProfilePage";
import { UsersPage } from "./users/UsersPage";
import { ClientsPage } from "./clients/ClientsPage";
import { Shell } from "./Shell";
import { BoardPage } from "./board/BoardPage";
import { FormsPage } from "./forms/FormsPage";
import { FormEditor } from "./forms/FormEditor";
import { StockPage } from "./stock/StockPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (count, e) => !(e instanceof ApiError && e.status > 0 && e.status < 500) && count < 2,
    },
  },
});

function AuthGate() {
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: qk.me,
    queryFn: () => api<{ user: User }>("/api/auth/me").then((r) => r.user).catch((e) => {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }),
    staleTime: Infinity,
  });
  // senha digitada no login, guardada só em memória: evita pedi-la de novo na troca obrigatória
  const [typedPassword, setTypedPassword] = useState<string>();

  useEffect(() => {
    const onExpired = () => setSession(qc, null);
    window.addEventListener("auth:required", onExpired);
    return () => window.removeEventListener("auth:required", onExpired);
  }, [qc]);

  // Link de convite/redefinição: tela pública, antes de qualquer verificação de sessão
  const invite = location.pathname.match(/^\/convite\/([\w-]+)/);
  if (invite) return <AcceptInvitePage token={invite[1]} onDone={(user) => setSession(qc, user)} />;
  const confirmEmail = location.pathname.match(/^\/confirmar-email\/([\w-]+)/);
  if (confirmEmail) return <ConfirmEmailPage token={confirmEmail[1]} />;
  // "Esqueci minha senha": telas públicas, fora da tela de login
  if (location.pathname === "/esqueci-senha") return <ForgotPasswordPage />;
  if (location.pathname === "/redefinir-senha") return <ResetPasswordPage onDone={(user) => setSession(qc, user)} />;

  if (me.isPending) return <div style={{ display: "grid", placeItems: "center", minHeight: "100dvh" }}><Spinner label="Carregando" /></div>;
  if (me.isError) return <ErrorState error={me.error} onRetry={() => me.refetch()} />;
  if (!me.data) return <LoginPage onSuccess={(user, password) => { setTypedPassword(password); setSession(qc, user); }} />;
  if (me.data.must_change_password) {
    return (
      <ForcePasswordPage
        user={me.data}
        currentPassword={typedPassword}
        onDone={(user) => { setTypedPassword(undefined); setSession(qc, user); }}
        onCancel={() => { setTypedPassword(undefined); api("/api/auth/logout", { method: "POST" }).finally(() => setSession(qc, null)); }}
      />
    );
  }
  return <Outlet />;
}

function AdminOnly({ children }: { children: React.ReactNode }) {
  return useMe()?.role === "admin" ? <>{children}</> : <Navigate to="/" replace />;
}

function FormEditorRoute() {
  const { id } = useParams();
  return <FormEditor key={id ?? "new"} id={id} />;
}

const router = createBrowserRouter([
  {
    element: <AuthGate />,
    children: [
      {
        element: <Shell />,
        children: [
          { index: true, element: <BoardPage />, handle: { title: "Pedidos" } },
          { path: "forms", element: <FormsPage />, handle: { title: "Formulários" } },
          { path: "forms/new", element: <FormEditorRoute />, handle: { title: "Novo formulário", back: "/forms" } },
          { path: "forms/:id", element: <FormEditorRoute />, handle: { title: "Editar formulário", back: "/forms" } },
          { path: "columns", element: <Navigate to="/" replace /> }, // etapas agora são editadas no próprio quadro
          { path: "clients", element: <ClientsPage />, handle: { title: "Pedidos" } },
          { path: "estoque", element: <StockPage />, handle: { title: "Estoque" } },
          { path: "perfil", element: <ProfilePage />, handle: { title: "Perfil" } },
          { path: "users", element: <AdminOnly><UsersPage /></AdminOnly>, handle: { title: "Usuários" } },
          { path: "*", element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ConfirmProvider>
          <RouterProvider router={router} />
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
