import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

export default defineConfig({
  root: here('./client'),
  plugins: [react()],
  resolve: {
    alias: { '@shared': here('./shared') },
  },
  server: {
    port: 5173,
    strictPort: true,
    open: process.env.NO_OPEN !== '1',
    fs: { allow: [here('.')] },
  },
  build: {
    outDir: here('./dist/client'),
    emptyOutDir: true,
  },
});
