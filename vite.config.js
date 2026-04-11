import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './', 
  plugins: [react(), tailwindcss()],
  build: {
    assetsDir: '', // This is the change! It removes the "assets/" subfolder requirement
    emptyOutDir: true,
  },
  preview: {
    allowedHosts: true,
    port: 8080,
    host: '0.0.0.0'
  }
});
