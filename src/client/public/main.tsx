import "../styles/base.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PublicForm } from "./PublicForm";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PublicForm />
  </StrictMode>
);
