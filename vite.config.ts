
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // GitHub Pages serves from /<repo-name>/; the workflow sets VITE_BASE. On the laptop it stays "/".
  base: process.env.VITE_BASE ?? "/",
  plugins: [react(), tailwindcss()],

  server: {
    host: "127.0.0.1",
    port: 5174,
    strictPort: true,
    headers: {
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Content-Security-Policy": "frame-ancestors 'self'",
    },

    proxy: {
      "/api": {
        target: "http://127.0.0.1:3001",
        changeOrigin: true,
      },
    },
  },
});
