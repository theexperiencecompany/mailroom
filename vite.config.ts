import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: "web",
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true, chunkSizeWarningLimit: 1000 },
  test: { root: ".", testTimeout: 30_000, hookTimeout: 30_000, include: ["tests/**/*.test.ts"] },
});
