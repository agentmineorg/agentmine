import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  root: '.',
  server: {
    port: 5174,
    host: '0.0.0.0',
    proxy: {
      '/api': { target: 'http://127.0.0.1:4200', changeOrigin: true },
      '/SKILL.md': { target: 'http://127.0.0.1:4200', changeOrigin: true },
      '/llms.txt': { target: 'http://127.0.0.1:4200', changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
