import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// Set VITE_BASE=/repo-name/ when hosting on GitHub Pages under a sub-path.
const base = process.env.VITE_BASE ?? '/';

export default defineConfig({
  base,
  define: {
    // Shown in Settings → About & Updates so you can tell which version a phone is running
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // a new version waits until the ME taps “Update now”, so a half-filled form is never wiped
      strategies: 'generateSW',
      // We ship our own public/manifest.json (linked from index.html)
      manifest: false,
      injectRegister: false, // registered manually in src/main.tsx
      includeAssets: ['favicon.svg', 'manifest.json', 'icons/*.png'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,woff2,docx}'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          docs: ['pizzip', 'docxtemplater', 'jszip', 'file-saver'],
          db: ['dexie', 'dexie-react-hooks'],
        },
      },
    },
  },
});
