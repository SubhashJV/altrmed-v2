import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './', // MUST be at the top
  plugins: [
    react(),
    tailwindcss(),
  ],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
  preview: {
    allowedHosts: true,
    port: 8080,
    host: '0.0.0.0',
    strictPort: true
  }
});
