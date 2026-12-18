import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => {
  const root = fileURLToPath(new URL(".", import.meta.url));
  const env = loadEnv(mode, root, ["PUBLIC_WORKSPACE_NAME", "DEV_API_ORIGIN"]);
  const name = (env.PUBLIC_WORKSPACE_NAME ?? "Retail operations").trim();
  if (!name || name.length > 60) throw new Error("Invalid PUBLIC_WORKSPACE_NAME");
  const target = env.DEV_API_ORIGIN ?? "http://127.0.0.1:3000";
  const url = URL.canParse(target) ? new URL(target) : undefined;
  if (!url || url.origin !== target || !["http:", "https:"].includes(url.protocol))
    throw new Error("Invalid DEV_API_ORIGIN");
  return {
    root,
    cacheDir: mode === "test" ? "node_modules/.vite-test" : "node_modules/.vite",
    resolve: { dedupe: ["react", "react-dom"] },
    optimizeDeps: { include: ["react", "react-dom/client", "recharts"] },
    plugins: [react(), tailwindcss()],
    envPrefix: [],
    define: { __WORKSPACE_NAME__: JSON.stringify(name) },
    server: {
      host: "127.0.0.1",
      strictPort: true,
      proxy: { "/health/": target, "/api/": target },
    },
    test: { environment: "jsdom" },
  };
});
