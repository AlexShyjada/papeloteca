import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useParams } from "react-router";
import { ApiError, api } from "../lib/api";
import { ToastProvider } from "../ui/Toast";
import { ConfirmProvider } from "../ui/Confirm";
import { ErrorState } from "../ui/Feedback";
import { Spinner } from "../ui/Button";
import { qk, setSession } from "./queries";
import { LoginPage } from "./LoginPage";
import { Shell } from "./Shell";
import { BoardPage } from "./board/BoardPage";
import { FormsPage } from "./forms/FormsPage";
import { FormEditor } from "./forms/FormEditor";
import { ColumnsPage } from "./columns/ColumnsPage";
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
    queryFn: () => api("/api/auth/me").then(() => true).catch((e) => {
      if (e instanceof ApiError && e.status === 401) return false;
      throw e;
    }),
    staleTime: Infinity,
  });

  useEffect(() => {
    const onExpired = () => setSession(qc, false);
    window.addEventListener("auth:required", onExpired);
    return () => window.removeEventListener("auth:required", onExpired);
  }, [qc]);

  if (me.isPending) return <div style={{ display: "grid", placeItems: "center", minHeight: "100dvh" }}><Spinner label="Carregando" /></div>;
  if (me.isError) return <ErrorState error={me.error} onRetry={() => me.refetch()} />;
  if (!me.data) return <LoginPage onSuccess={() => setSession(qc, true)} />;
  return <Outlet />;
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
          { index: true, element: <BoardPage />, handle: { title: "Quadro" } },
          { path: "forms", element: <FormsPage />, handle: { title: "Formulários" } },
          { path: "forms/new", element: <FormEditorRoute />, handle: { title: "Novo formulário", back: "/forms" } },
          { path: "forms/:id", element: <FormEditorRoute />, handle: { title: "Editar formulário", back: "/forms" } },
          { path: "columns", element: <ColumnsPage />, handle: { title: "Etapas" } },
          { path: "estoque", element: <StockPage />, handle: { title: "Estoque" } },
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
