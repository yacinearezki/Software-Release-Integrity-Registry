import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        history: fileURLToPath(new URL('./history.html', import.meta.url)),
        login: fileURLToPath(new URL('./login.html', import.meta.url)),
        signup: fileURLToPath(new URL('./signup.html', import.meta.url)),
        register: fileURLToPath(new URL('./register.html', import.meta.url)),
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
