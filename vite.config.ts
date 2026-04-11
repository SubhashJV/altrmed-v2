import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig({
  // ... your other plugins/config
  base: './', // CRITICAL: This ensures your JS/CSS files are found
  plugins: [react()],
  preview: {
    allowedHosts: true, // This is the "Nuclear Option" - it tells Vite to stop checking hostnames
    port: 8080,
    host: '0.0.0.0',
    strictPort: true
  },
  // If you also use the dev server, add it here too:
  server: {
    allowedHosts: true
  }
})
