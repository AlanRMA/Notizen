import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react()],
  // Paths relativos: no asset protocol do Tauri, `/assets/...` absoluto
  // pode falhar ao carregar CSS de chunks lazy (HUD do tldraw).
  base: './',
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    ...(host
      ? {
          host,
          hmr: {
            protocol: 'ws' as const,
            host,
            port: 1421,
          },
        }
      : { host: false }),
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_*'],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'safari13',
    minify: process.env.TAURI_ENV_DEBUG ? false : 'oxc',
    sourcemap: Boolean(process.env.TAURI_ENV_DEBUG),
    chunkSizeWarningLimit: 1_500,
    // Mantém o CSS do tldraw no CSS principal (não só no chunk lazy).
    cssCodeSplit: true,
  },
});
