import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2022',        // top-level await: the game loads the real asset packs before it starts
    assetsInlineLimit: 0
  }
});
