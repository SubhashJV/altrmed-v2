import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './', // Force relative paths for CSS/JS
  plugins: [react(), tailwindcss()],
  build: {
    assetsDir: 'assets',
    emptyOutDir: true, // Ensures old files don't stay in the dist folder
  },
  preview: {
    allowedHosts: true,
    port: 8080,
    host: '0.0.0.0'
  }
});
