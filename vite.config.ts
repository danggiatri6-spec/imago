import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  test: {
    exclude: ["node_modules/**", "dist/**", "e2e/**"],
  },
  plugins: [react()],
  worker: {
    format: "es",
  },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        // admin.html relies on a client-side account store unless the API is
        // configured, so it is only emitted when explicitly enabled.
        ...(process.env.VITE_ENABLE_LOCAL_ADMIN === "true"
          ? { admin: resolve(__dirname, "admin.html") }
          : {}),
      },
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/@react-three/")) {
            return "r3f-ecosystem";
          }
          if (id.includes("node_modules/three/")) {
            return "three-core";
          }
          if (id.includes("node_modules/react/") || id.includes("node_modules/react-dom/")) {
            return "react-vendor";
          }
          return undefined;
        },
      },
    },
  },
});
