import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [
    tailwindcss(), // Tailwind should usually come BEFORE react() in v4
    react(),
  ],
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
});