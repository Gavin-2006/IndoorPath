import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath } from "node:url";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [vue()],
  build: { outDir: "../dist/admin", emptyOutDir: true },
  server: {
    host: "127.0.0.1",
    port: Number(process.env.ADMIN_DEV_PORT || 26124),
    strictPort: true,
    // New shared modules in ../src are outside the admin root watcher.
    // Check the filesystem on import so a running server sees added files.
    fs: { allow: [".."], cachedChecks: false },
    proxy: {
      "/api/indoorpath/v1/": {
        target: "http://127.0.0.1:" + (process.env.ADMIN_API_PORT || "26122"),
        changeOrigin: false,
      },
    },
  },
});
