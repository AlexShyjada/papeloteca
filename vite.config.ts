import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  plugins: [react(), cloudflare()],
  environments: {
    client: {
      build: {
        rollupOptions: {
          // Dois apps independentes: o painel (admin) e o formulário público (leve, sem router/query)
          input: { admin: "index.html", form: "form.html" },
        },
      },
    },
  },
});
