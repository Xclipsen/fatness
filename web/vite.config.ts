import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      cleanupOutdatedCaches: true,
      workbox: {
        clientsClaim: true,
        skipWaiting: true,
        importScripts: ["/push-handler.js"]
      },
      includeAssets: ["icons/icon.svg"],
      manifest: {
        lang: "de",
        name: "Fatness",
        short_name: "Fatness",
        description: "Mobile-first PPL workout tracker",
        theme_color: "#0d0f11",
        background_color: "#0d0f11",
        display: "standalone",
        start_url: "/today",
        icons: [
          {
            src: "/icons/icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable"
          }
        ]
      }
    })
  ],
  server: {
    port: 5173
  }
});
