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
        skipWaiting: true
      },
      includeAssets: ["icons/icon.svg"],
      manifest: {
        name: "Fatness",
        short_name: "Fatness",
        description: "Mobile-first PPL workout tracker",
        theme_color: "#121417",
        background_color: "#121417",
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
