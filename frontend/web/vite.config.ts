import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// 홈페이지 앱. 관리자(admin)와 완전 독립 — 별도 빌드/테마/포트.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 3009,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8085', changeOrigin: true },
    },
  },
  preview: { port: 3009 },
});
