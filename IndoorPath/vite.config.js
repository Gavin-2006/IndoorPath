import { defineConfig } from "vite";
import uniModule from "@dcloudio/vite-plugin-uni";

const uni = uniModule.default || uniModule;
export default defineConfig({
  plugins: [uni()],
  // Pre-bundle the map renderer so opening the first map doesn't reload the guest session.
  optimizeDeps: { include: process.env.UNI_PLATFORM === "h5" ? ["three"] : [] },
  server: {
    host: "127.0.0.1",
    port: 26120,
    strictPort: true,
    proxy: {
      "/api/indoorpath/assistant": "http://127.0.0.1:26122",
      "/api/indoorpath/v1/": "http://127.0.0.1:26122",
    },
  },
});
