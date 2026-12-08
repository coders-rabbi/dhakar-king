import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  optimizeDeps: { exclude: ["@babylonjs/havok"] }, // .wasm ফাইল যেন ঠিক পথে লোড হয়
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 2000 },
});
