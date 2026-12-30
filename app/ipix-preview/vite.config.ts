import { execFileSync } from "node:child_process";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Local design work only. No app router, runtime clients, or API proxies.
export default defineConfig(({ command }) => {
  if (command !== "serve")
    throw new Error("The iPix preview is development-only");
  execFileSync("bun", ["run", "generate:app-config"], {
    cwd: path.resolve(import.meta.dirname, "../.."),
    stdio: "inherit",
  });
  return {
    root: import.meta.dirname,
    publicDir: false,
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": path.resolve(import.meta.dirname, "../src") } },
    server: { host: "127.0.0.1", port: 3202, strictPort: true },
  };
});
