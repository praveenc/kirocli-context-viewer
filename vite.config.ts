import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The UI builds to dist/web. The server serves it from 127.0.0.1 under a strict CSP
// (script-src 'self'; style-src 'self'), so the build must not emit inline scripts or styles.
export default defineConfig({
  root: "src/web",
  base: "./",
  plugins: [react()],
  build: {
    outDir: "../../dist/web",
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    sourcemap: false,
    target: "es2022",
    // These have light-dark(), so the build keeps it.
    cssTarget: ["chrome123", "firefox120", "safari17.5"],
    chunkSizeWarningLimit: 1500,
  },
  server: { host: "127.0.0.1", strictPort: true },
});
