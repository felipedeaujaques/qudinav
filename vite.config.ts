import { defineConfig } from 'vite';

export default defineConfig({
  // Served from https://felipedeaujaques.github.io/qudinav/
  base: '/qudinav/',
  worker: {
    format: 'es',
  },
});
