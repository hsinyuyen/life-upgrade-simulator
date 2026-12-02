import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  server: { port: 3002, host: '0.0.0.0' },
  plugins: [tailwindcss(), react()],
  build: {
    // Firebase is the heavy dependency; keep it out of the main bundle so first paint is fast.
    rollupOptions: {
      output: { manualChunks: { firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'] } },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
