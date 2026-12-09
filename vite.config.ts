import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  // The repository intentionally vendors full upstream projects. Restrict
  // dependency discovery to Breezze's own HTML entry so unrelated upstream
  // extension/docs HTML cannot become optimizer entries.
  optimizeDeps: { entries: ["index.html"] },
  server: {
    host: "127.0.0.1", port: 5173, strictPort: true,
    proxy: { "/api": { target: "http://127.0.0.1:8765", rewrite: path => path.replace(/^\/api/, "") },
      "/listen-together": {target:"http://127.0.0.1:8787",ws:true,rewrite:path=>path.replace(/^\/listen-together/,"")} },
  },
  build: { outDir: "dist", target: "es2022" },
});
