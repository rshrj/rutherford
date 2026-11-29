import { defineConfig } from 'vite';

// Relative base so the same build works at / (npm run app) and at /rutherford/ (GitHub Pages).
export default defineConfig({
  base: './',
});
