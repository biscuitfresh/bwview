import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

const ROOT = import.meta.dirname

export default defineConfig({
  root: resolve(ROOT, 'src/renderer'),
  base: './',
  resolve: {
    alias: {
      '@shared': resolve(ROOT, 'src/shared'),
      '@parser': resolve(ROOT, 'src/parser')
    }
  },
  plugins: [react()],
  build: {
    outDir: resolve(ROOT, 'dist'),
    emptyOutDir: true
  },
  server: {
    fs: {
      allow: [ROOT]
    }
  }
})
